"""Static and dry-run checks for the new Windows utility tweak."""

from optimasi.core.executor import TweakExecutor
from optimasi.tweaks import PRESETS, TWEAK_BY_ID
from optimasi.tweaks.models import RegSet


def test_long_paths_is_opt_in_and_only_touches_documented_value():
    tweak = TWEAK_BY_ID["sys_win32_long_paths"]
    assert not tweak.default_selected
    assert all(tweak.id not in p.tweak_ids for p in PRESETS)
    apply, = tweak.apply_actions
    revert, = tweak.revert_actions
    assert isinstance(apply, RegSet) and isinstance(revert, RegSet)
    for action in (apply, revert):
        assert (action.hive, action.subkey, action.name, action.reg_type) == (
            "HKLM", r"SYSTEM\CurrentControlSet\Control\FileSystem", "LongPathsEnabled", "REG_DWORD",
        )
    assert (apply.value, revert.value) == (1, 0)
    result = TweakExecutor(dry_run=True, log_cb=lambda _: None).run_tweaks([tweak])
    assert (result.succeeded, result.failed, result.session_file) == (1, 0, None)
