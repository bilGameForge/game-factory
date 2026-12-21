extends "res://tests/test_base.gd"
const M := preload("res://scripts/actions/move_modes.gd")
const WALL: Dictionary = {"wall": true, "normal": Vector3(0, 0, 1), "top_y": 5.0, "climbable": true, "grounded": false}


func _ground(edge_x: float) -> Callable:
	return func(p: Vector3) -> float: return 0.0 if p.x < edge_x else -2.0


func test_create_defaults() -> void:
	var st: Dictionary = M.create({"flySpeed": 12.0})
	check(st["mode"] == "walk" and st["flySpeed"] == 12.0 and st["crouchSpeedMult"] == 0.4, "defaults + override")


func test_crouch_speed_and_height() -> void:
	var st: Dictionary = M.create()
	check(M.speed_mult(st) == 1.0 and M.height(st, 1.8) == 1.8, "standing")
	M.set_crouch(st, true)
	check(is_equal_approx(M.speed_mult(st), 0.4) and is_equal_approx(M.height(st, 1.8), 1.08), "crouched")


func test_crouch_blocked_by_low_ceiling() -> void:
	var st: Dictionary = M.create()
	M.set_crouch(st, true)
	check(M.set_crouch(st, false, 1.2), "still crouched under low ceiling")
	check(not M.set_crouch(st, false, 2.0), "stands with headroom")
	check(st["mode"] == "walk", "walk again")


func test_edge_guard_refuses_drop() -> void:
	var st: Dictionary = M.create()
	var out: Vector3 = M.edge_guard(st, Vector3(0.9, 0, 0), Vector3(0.5, 0, 0), _ground(1.0))
	check(out.x < 0.11, "stopped near the edge, got %s" % out.x)


func test_edge_guard_allows_small_drop_and_flat() -> void:
	var st: Dictionary = M.create()
	var flat: Callable = func(_p: Vector3) -> float: return 0.0
	check(M.edge_guard(st, Vector3.ZERO, Vector3(0.3, 0, 0.2), flat) == Vector3(0.3, 0, 0.2), "flat unchanged")
	var step: Callable = func(p: Vector3) -> float: return 0.0 if p.x < 1.0 else -0.3
	check(M.edge_guard(st, Vector3(0.9, 0, 0), Vector3(0.5, 0, 0), step).x == 0.5, "small drop ok")


func test_edge_guard_slides_along_edge() -> void:
	var st: Dictionary = M.create()
	var out: Vector3 = M.edge_guard(st, Vector3(0.95, 0, 0), Vector3(0.5, 0, 0.4), _ground(1.0))
	check(out.x < 0.1 and is_equal_approx(out.z, 0.4), "x trimmed, z kept: %s" % out)


func test_edge_guard_no_ground_is_refused() -> void:
	var st: Dictionary = M.create()
	var g: Callable = func(p: Vector3) -> float: return 0.0 if p.x < 1.0 else NAN
	check(M.edge_guard(st, Vector3(0.9, 0, 0), Vector3(0.5, 0, 0), g).x < 0.11, "void refused")


func test_climb_attach_requires_pushing_into_climbable_wall() -> void:
	var st: Dictionary = M.create()
	check(not M.try_attach(st, WALL, Vector3.ZERO, Vector3(0, 0, 1)), "moving away")
	check(not M.try_attach(st, {"wall": true, "normal": Vector3(0, 0, 1), "climbable": false}, Vector3.ZERO, Vector3(0, 0, -1)), "not climbable")
	check(M.try_attach(st, WALL, Vector3.ZERO, Vector3(0, 0, -1)) and st["mode"] == "climb", "attached")


func test_climb_velocity_directions() -> void:
	var st: Dictionary = M.create()
	M.try_attach(st, WALL, Vector3.ZERO, Vector3(0, 0, -1))
	var up: Vector3 = M.climb_velocity(st, Vector2(0, 1), WALL, Vector3.ZERO)
	check(up.y == 2.0 and up.z < 0.0, "up and stick into wall: %s" % up)
	var side: Vector3 = M.climb_velocity(st, Vector2(1, 0), WALL, Vector3.ZERO)
	check(absf(side.x) == 1.5 and side.y == 0.0, "side along wall: %s" % side)
	check(M.climb_velocity(st, Vector2(0, -1), WALL, Vector3.ZERO).y == -2.0, "down")


func test_climb_detaches_at_bottom_and_when_wall_lost() -> void:
	var st: Dictionary = M.create()
	M.try_attach(st, WALL, Vector3.ZERO, Vector3(0, 0, -1))
	var g: Dictionary = WALL.duplicate()
	g["grounded"] = true
	M.climb_velocity(st, Vector2(0, -1), g, Vector3.ZERO)
	check(st["mode"] == "walk", "bottom detach")
	M.try_attach(st, WALL, Vector3.ZERO, Vector3(0, 0, -1))
	M.climb_velocity(st, Vector2(0, 1), {"wall": false}, Vector3.ZERO)
	check(st["mode"] == "walk", "wall lost")


func test_mantle_at_top_reaches_target() -> void:
	var st: Dictionary = M.create()
	M.try_attach(st, WALL, Vector3.ZERO, Vector3(0, 0, -1))
	var pos: Vector3 = Vector3(0, 4.2, 0)
	check(M.climb_velocity(st, Vector2(0, 1), WALL, pos) == Vector3.ZERO and M.is_mantling(st), "mantle starts")
	var to: Vector3 = st["mantle"]["to"]
	check(is_equal_approx(to.y, 5.0) and to.z < 0.0, "target on top, over the wall: %s" % to)
	for i: int in 100:
		if not M.is_mantling(st):
			break
		pos += M.mantle_velocity(st, pos, 0.05) * 0.05
	check(not M.is_mantling(st) and st["mode"] == "walk" and pos.distance_to(to) < 0.01, "mantle done at %s" % pos)


func test_jump_off_pushes_away() -> void:
	var st: Dictionary = M.create()
	M.try_attach(st, WALL, Vector3.ZERO, Vector3(0, 0, -1))
	var v: Vector3 = M.jump_off(st, WALL)
	check(v.z > 0.0 and v.y > 0.0 and st["mode"] == "walk", "pushed off: %s" % v)


func test_fly_double_tap_toggle() -> void:
	var st: Dictionary = M.create()
	check(not M.register_jump(st, 1.0), "first tap")
	check(M.register_jump(st, 1.2) and st["mode"] == "fly", "second tap flies")
	check(not M.register_jump(st, 5.0), "slow tap no toggle")
	check(M.register_jump(st, 5.1) and st["mode"] == "walk", "double tap off")


func test_fly_velocity_and_sprint() -> void:
	var st: Dictionary = M.create()
	check(M.fly_velocity(st, Vector3(1, 0, 0), false, false, false) == Vector3.ZERO, "walk mode no fly vel")
	M.set_fly(st, true)
	var v: Vector3 = M.fly_velocity(st, Vector3(1, 0, 0), true, false, false)
	check(v == Vector3(8, 5, 0), "fly %s" % v)
	check(M.fly_velocity(st, Vector3(0, 0, 2), false, true, true) == Vector3(0, -5, 16), "sprint down, normalised dir")
	check(M.fly_velocity(st, Vector3.ZERO, true, true, false) == Vector3.ZERO, "up+down cancel")


func test_fly_land_and_max_height() -> void:
	var st: Dictionary = M.create({"maxHeight": 10.0})
	M.set_fly(st, true)
	check(not M.fly_land(st, true, false), "grounded but not descending stays")
	check(M.clamp_height(st, Vector3(0, 5, 0), 9.9, 0.1).y < 1.01, "clamped near ceiling")
	check(M.clamp_height(st, Vector3(0, -5, 0), 9.0, 0.1).y == -5.0, "descending free")
	check(M.fly_land(st, true, true) and st["mode"] == "walk", "lands")
