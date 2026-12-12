"""Offline tests. All installation and config paths use synthetic temporary files."""
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from optimasi.core import game_profiles as profiles

ENABLED = "DFFlagTextureQualityOverrideEnabled"
QUALITY = "DFIntTextureQualityOverride"


class PlayerFlags(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        env = patch.dict(os.environ, {k: tmp.name for k in ("LOCALAPPDATA", "ProgramFiles", "ProgramFiles(x86)")})
        env.start()
        self.addCleanup(env.stop)
        self.player = self.root / "Roblox" / "Versions" / "version-player"
        self.player.mkdir(parents=True)
        self.exe = self.player / "RobloxPlayerBeta.exe"
        self.exe.touch()
        self.cfg = self.player / "ClientSettings" / "ClientAppSettings.json"

    def test_only_player(self):
        self.exe.unlink()
        (self.player / "RobloxStudioBeta.exe").touch()
        self.assertEqual(profiles.get_roblox_fflag_status()["targets"], [])
        self.assertFalse(profiles.apply_roblox_fflags()[0])
        self.assertFalse(self.cfg.parent.exists())

    def test_choose_one_newest_candidate(self):
        old = self.player.parent / "version-zzz"
        old.mkdir()
        older = old / self.exe.name
        older.touch()
        os.utime(older, (1_600_000_000, 1_600_000_000))
        self.assertEqual(profiles.get_roblox_fflag_status()["roblox_dirs"], [str(self.player)])
        self.assertTrue(profiles.apply_roblox_fflags()[0])
        self.assertFalse((old / "ClientSettings").exists())

    def test_read_only_and_dry_runs(self):
        self.assertEqual(profiles.get_roblox_fflag_status()["targets"][0]["state"], "missing")
        self.assertTrue(profiles.apply_roblox_fflags(dry_run=True)[0])
        self.assertTrue(profiles.inject_custom_roblox_fflags({"texture_quality": 0}, dry_run=True)[0])
        self.assertIsNone(profiles.auto_reinject_roblox_if_needed())
        self.assertFalse(self.cfg.parent.exists())

    def test_roundtrip(self):
        self.assertTrue(profiles.apply_roblox_fflags("ultra_fps")[0])
        self.assertEqual(json.loads(self.cfg.read_text()), {ENABLED: True, QUALITY: 0})
        result = profiles.get_roblox_fflag_status("ultra_fps")
        self.assertFalse(result["game_effect_verified"])
        self.assertEqual(result["targets"][0]["state"], "match")
        self.assertTrue(result["targets"][0]["backup"])
        self.assertEqual(profiles.get_roblox_fflag_status()["targets"][0]["state"], "different")
        self.assertTrue(profiles.revert_roblox_fflags(dry_run=True)[0])
        self.assertTrue(self.cfg.exists())
        self.assertTrue(profiles.revert_roblox_fflags()[0])
        self.assertFalse(self.cfg.exists())

    def test_keep_new_unrelated_keys_and_first_backup(self):
        self.cfg.parent.mkdir()
        original = {"other": "same", ENABLED: "False", QUALITY: 2}
        self.cfg.write_text(json.dumps(original))
        self.assertFalse(profiles.revert_roblox_fflags()[0])
        self.assertTrue(profiles.apply_roblox_fflags()[0])
        self.assertTrue(profiles.apply_roblox_fflags("ultra_fps")[0])
        updated = json.loads(self.cfg.read_text())
        self.assertEqual(updated["other"], "same")
        self.cfg.write_text(json.dumps({**updated, "new": 7}))
        self.assertTrue(profiles.revert_roblox_fflags()[0])
        self.assertEqual(json.loads(self.cfg.read_text()), {**original, "new": 7})

    def test_refuse_bad_config(self):
        self.cfg.parent.mkdir()
        for raw in ("{", "[]", '{"a":0,"a":1}', '{"bad":NaN}'):
            self.cfg.write_text(raw)
            self.assertEqual(profiles.get_roblox_fflag_status()["targets"][0]["state"], "invalid")
            self.assertFalse(profiles.apply_roblox_fflags()[0])
            self.assertEqual(self.cfg.read_text(), raw)

    def test_legacy_options_refused(self):
        for options in ({"texture_quality": False}, {"texture_quality": 2},
                        {"texture_quality": 1, "custom_json": "{}"}, {"fps_cap": 240}):
            self.assertFalse(profiles.inject_custom_roblox_fflags(options)[0])
        self.assertFalse(profiles.apply_roblox_fflags("unknown")[0])
        self.assertFalse(self.cfg.exists())

    def test_type_sensitive_match(self):
        self.cfg.parent.mkdir()
        self.cfg.write_text(json.dumps({ENABLED: 1, QUALITY: True}))
        self.assertEqual(profiles.get_roblox_fflag_status()["targets"][0]["state"], "different")

    def test_refuse_tampered_backup(self):
        self.assertTrue(profiles.apply_roblox_fflags()[0])
        backup = self.cfg.parent / "Optimasi.TextureBackup.json"
        backup.write_text(json.dumps({"format": "Optimasi.Texture.v1", "existed": True,
                                      "original": {"other": 5}}))
        before = self.cfg.read_bytes()
        self.assertFalse(profiles.revert_roblox_fflags()[0])
        self.assertEqual(self.cfg.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
