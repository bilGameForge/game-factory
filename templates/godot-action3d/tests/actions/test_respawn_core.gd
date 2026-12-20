extends "res://tests/test_base.gd"
const R := preload("res://scripts/actions/respawn_core.gd")


func _st(ordered: bool = false) -> Dictionary:
	return R.create({"delay": 2.0, "invuln": 1.5, "kill_y": -10.0, "default_spawn": Vector3(0, 1, 0), "yaw": 0.5, "ordered": ordered})


func test_respawn_at_default_after_delay() -> void:
	var st: Dictionary = _st()
	R.died(st, "hero")
	check(R.step(st, 1.0, {}).is_empty(), "not yet")
	var out: Array = R.step(st, 1.1, {})
	check(out.size() == 1 and out[0]["who"] == "hero" and out[0]["pos"] == Vector3(0, 1, 0) and out[0]["yaw"] == 0.5, "default spawn " + str(out))


func test_checkpoint_activation_and_spawn() -> void:
	var st: Dictionary = _st()
	R.add_checkpoint(st, "a", Vector3(20, 0, 0), 3.0, 1.0)
	check(R.touch(st, Vector3(50, 0, 0)) == "", "out of range")
	check(R.touch(st, Vector3(21, 0, 0)) == "a", "in range")
	R.died(st, "hero")
	var out: Array = R.step(st, 2.0, {})
	check(out[0]["pos"] == Vector3(20, 0, 0) and out[0]["yaw"] == 1.0, "respawn at checkpoint")


func test_ordered_only_forward() -> void:
	var st: Dictionary = _st(true)
	R.add_checkpoint(st, "a", Vector3(0, 0, 0), 2.0, 0.0, 0)
	R.add_checkpoint(st, "b", Vector3(10, 0, 0), 2.0, 0.0, 1)
	check(R.touch(st, Vector3(10, 0, 0)) == "b", "b first")
	check(R.touch(st, Vector3(0, 0, 0)) == "", "cannot go back to a")
	st = _st(false)
	R.add_checkpoint(st, "a", Vector3(0, 0, 0), 2.0, 0.0, 0)
	R.add_checkpoint(st, "b", Vector3(10, 0, 0), 2.0, 0.0, 1)
	R.touch(st, Vector3(10, 0, 0))
	check(R.touch(st, Vector3(0, 0, 0)) == "a", "unordered may go back")


func test_invulnerability_window() -> void:
	var st: Dictionary = _st()
	R.died(st, "hero")
	R.step(st, 2.0, {})
	check(R.invulnerable(st, "hero"), "invuln after respawn")
	R.step(st, 1.0, {})
	check(R.invulnerable(st, "hero"), "still")
	R.step(st, 0.6, {})
	check(not R.invulnerable(st, "hero"), "expired")
	check(not R.invulnerable(st, "nobody"), "unknown not invulnerable")


func test_kill_plane_counts_as_death() -> void:
	var st: Dictionary = _st()
	R.step(st, 0.1, {"hero": Vector3(0, -11, 0)})
	check((st["events"] as Array).any(func(e: Dictionary) -> bool: return e["type"] == "fell"), "fell event")
	check(R.is_dead(st, "hero"), "dead")
	R.step(st, 0.1, {"hero": Vector3(0, -12, 0)})
	var out: Array = R.step(st, 2.0, {"hero": Vector3(0, -13, 0)})
	check(out.size() == 1, "single respawn, no re-death loop")


func test_independent_timers() -> void:
	var st: Dictionary = _st()
	R.died(st, "a")
	R.step(st, 1.0, {})
	R.died(st, "b")
	var out: Array = R.step(st, 1.0, {})
	check(out.size() == 1 and out[0]["who"] == "a", "a first")
	out = R.step(st, 1.0, {})
	check(out.size() == 1 and out[0]["who"] == "b", "b later")


func test_double_death_ignored() -> void:
	var st: Dictionary = _st()
	check(R.died(st, "a"), "first")
	R.step(st, 1.0, {})
	check(not R.died(st, "a"), "second ignored, timer not reset")
	check(R.step(st, 1.1, {}).size() == 1, "respawns on original timer")


func test_team_checkpoints() -> void:
	var st: Dictionary = _st()
	R.add_checkpoint(st, "red", Vector3(5, 0, 0), 2.0, 0.0, -1, "red")
	R.add_checkpoint(st, "blue", Vector3(-5, 0, 0), 2.0, 0.0, -1, "blue")
	check(R.touch(st, Vector3(5, 0, 0), "blue") == "", "blue cannot use red")
	check(R.touch(st, Vector3(5, 0, 0), "red") == "red", "red activates")
	R.died(st, "r1", "red")
	R.died(st, "b1", "blue")
	var out: Array = R.step(st, 2.0, {})
	var by: Dictionary = {}
	for e: Dictionary in out:
		by[e["who"]] = e["pos"]
	check(by["r1"] == Vector3(5, 0, 0) and by["b1"] == Vector3(0, 1, 0), "red at checkpoint, blue default " + str(by))


func test_nearest_checkpoint_wins() -> void:
	var st: Dictionary = _st()
	R.add_checkpoint(st, "far", Vector3(3, 0, 0), 5.0)
	R.add_checkpoint(st, "near", Vector3(1, 0, 0), 5.0)
	check(R.touch(st, Vector3(0, 0, 0)) == "near", "nearest")
	check(R.touch(st, Vector3(0, 0, 0)) == "far", "next touch moves to other (already active excluded)")
