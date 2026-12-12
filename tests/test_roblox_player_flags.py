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
        for name, value in (("_registered_launch_exe", None), ("_running_players", ([], False))):
            mocked = patch.object(profiles, name, return_value=value)
            setattr(self, name, mocked.start())
            self.addCleanup(mocked.stop)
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

    def add_stale_candidate(self):
        old = self.player.parent / "version-zzz"
        old.mkdir()
        (old / self.exe.name).touch()
        return old

    def test_multiple_folders_require_confirmed_target(self):
        self.add_stale_candidate()
        report = profiles.get_roblox_fflag_status()
        self.assertEqual(report["source"], "ambiguous")
        self.assertFalse(profiles.apply_roblox_fflags()[0])
        self.assertFalse(self.cfg.parent.exists())

    def test_prefer_registered_player_instead_of_newest_folder(self):
        old = self.add_stale_candidate()
        self._registered_launch_exe.return_value = self.exe
        report = profiles.get_roblox_fflag_status()
        self.assertEqual(report["source"], "registered")
        self.assertEqual(report["roblox_dirs"], [str(self.player)])
        self.assertTrue(profiles.apply_roblox_fflags(expected_target=report["target_token"])[0])
        self.assertFalse((old / "ClientSettings").exists())

    def test_detect_different_running_player_and_block_writes(self):
        other = self.add_stale_candidate()
        self._registered_launch_exe.return_value = self.exe
        self._running_players.return_value = ([other / self.exe.name], False)
        report = profiles.get_roblox_fflag_status()
        self.assertTrue(report["player_running"])
        self.assertEqual(report["source"], "running")
        self.assertEqual(report["roblox_dirs"], [str(other)])
        self.assertTrue(profiles.apply_roblox_fflags(dry_run=True, expected_target=report["target_token"])[0])
        self.assertFalse(profiles.apply_roblox_fflags(expected_target=report["target_token"])[0])
        self.assertFalse((other / "ClientSettings").exists())

    def test_running_with_inaccessible_path_blocks_writes(self):
        self._running_players.return_value = ([None], False)
        report = profiles.get_roblox_fflag_status()
        self.assertTrue(report["player_running"])
        self.assertEqual(report["player_variant"], "unknown")
        self.assertFalse(profiles.apply_roblox_fflags()[0])
        self.assertFalse(self.cfg.parent.exists())

    def test_refuse_write_if_target_changes_after_scan(self):
        self._registered_launch_exe.return_value = self.exe
        token = profiles.get_roblox_fflag_status()["target_token"]
        other = self.add_stale_candidate()
        self._registered_launch_exe.return_value = other / self.exe.name
        self.assertFalse(profiles.apply_roblox_fflags(expected_target=token)[0])
        self.assertFalse((other / "ClientSettings").exists())

    def test_external_launcher_blocks_fallback_to_old_standard_folder(self):
        self._registered_launch_exe.return_value = self.root / "Bloxstrap" / "Bloxstrap.exe"
        report = profiles.get_roblox_fflag_status()
        self.assertEqual(report["targets"], [])
        self.assertEqual(report["player_variant"], "external")
        self.assertFalse(profiles.apply_roblox_fflags()[0])

    def test_detect_windows_store_folder_when_no_desktop_handler(self):
        (self.root / "Packages" / "ROBLOXCORPORATION.ROBLOX_test").mkdir(parents=True)
        report = profiles.get_roblox_fflag_status()
        self.assertEqual(report["targets"], [])
        self.assertEqual(report["player_variant"], "store")
        self.assertFalse(profiles.apply_roblox_fflags()[0])

    def test_detect_windows_store_running_alongside_desktop(self):
        self._registered_launch_exe.return_value = self.exe
        self._running_players.return_value = ([], True)
        report = profiles.get_roblox_fflag_status()
        self.assertTrue(report["player_running"])
        self.assertEqual(report["player_variant"], "store")
        self.assertFalse(profiles.apply_roblox_fflags()[0])

    def test_migrate_only_two_legacy_typed_keys_and_preserve_restore(self):
        self.cfg.parent.mkdir()
        original = {"other": {"unrelated": [2, False]}, ENABLED: True, QUALITY: 1}
        self.cfg.write_text(json.dumps(original))
        self.assertEqual(profiles.get_roblox_fflag_status()["targets"][0]["state"], "legacy_format")
        self.assertTrue(profiles.apply_roblox_fflags()[0])
        self.assertEqual(json.loads(self.cfg.read_text()), {**original, ENABLED: "True", QUALITY: "1"})
        self.assertEqual(profiles.get_roblox_fflag_status()["targets"][0]["state"], "match")
        self.assertTrue(profiles.revert_roblox_fflags()[0])
        self.assertEqual(json.loads(self.cfg.read_text()), original)

    def test_read_only_and_dry_runs(self):
        self.assertEqual(profiles.get_roblox_fflag_status()["targets"][0]["state"], "missing")
        self.assertTrue(profiles.apply_roblox_fflags(dry_run=True)[0])
        self.assertTrue(profiles.inject_custom_roblox_fflags({"texture_quality": 0}, dry_run=True)[0])
        self.assertIsNone(profiles.auto_reinject_roblox_if_needed())
        self.assertFalse(self.cfg.parent.exists())

    def test_roundtrip(self):
        self.assertTrue(profiles.apply_roblox_fflags("ultra_fps")[0])
        self.assertEqual(json.loads(self.cfg.read_text()), {ENABLED: "True", QUALITY: "0"})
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
