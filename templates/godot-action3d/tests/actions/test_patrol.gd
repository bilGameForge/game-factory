extends "res://tests/test_base.gd"
const P := preload("res://scripts/actions/patrol.gd")


func _route(mode: String, wait: Variant = 0.0) -> Dictionary:
	var pts: Array[Vector3] = [Vector3(0, 0, 0), Vector3(10, 0, 0), Vector3(10, 0, 10)]
	return P.create(pts, {"mode": mode, "wait": wait, "arrive_radius": 0.5})


func _types(st: Dictionary) -> Array:
	return (st["events"] as Array).map(func(e: Dictionary) -> String: return e["type"])


func test_dir_points_to_target_flat() -> void:
	var st: Dictionary = _route("loop")
	var r: Dictionary = P.step(st, Vector3(0, 3, 0), 0.1)  # at point 0 -> arrive, advance to 1
	check(r["arrived_index"] == 0, "arrive 0")
	r = P.step(st, Vector3(2, 3, 0), 0.1)
	check((r["dir"] as Vector3).is_equal_approx(Vector3(1, 0, 0)), "dir +x flat, got %s" % r["dir"])
	check(r["target"] == Vector3(10, 0, 0), "target is point 1")


func test_loop_wraps() -> void:
	var st: Dictionary = _route("loop")
	var seen: Array = []
	for p: Vector3 in [Vector3(0, 0, 0), Vector3(10, 0, 0), Vector3(10, 0, 10), Vector3(0, 0, 0)]:
		seen.append(P.step(st, p, 0.1)["arrived_index"])
	check(seen == [0, 1, 2, 0], "loop order %s" % str(seen))


func test_pingpong_reverses() -> void:
	var st: Dictionary = _route("pingpong")
	var seen: Array = []
	for p: Vector3 in [Vector3(0, 0, 0), Vector3(10, 0, 0), Vector3(10, 0, 10), Vector3(10, 0, 0), Vector3(0, 0, 0)]:
		seen.append(P.step(st, p, 0.1)["arrived_index"])
	check(seen == [0, 1, 2, 1, 0], "pingpong order %s" % str(seen))


func test_once_finishes_with_done_event() -> void:
	var st: Dictionary = _route("once")
	for p: Vector3 in [Vector3(0, 0, 0), Vector3(10, 0, 0), Vector3(10, 0, 10)]:
		P.step(st, p, 0.1)
	check(P.is_done(st), "done")
	check("done" in _types(st), "done event")
	var r: Dictionary = P.step(st, Vector3(5, 0, 5), 0.1)
	check((r["dir"] as Vector3) == Vector3.ZERO, "no steering after done")


func test_wait_holds_then_departs() -> void:
	var st: Dictionary = _route("loop", 1.0)
	var r: Dictionary = P.step(st, Vector3(0, 0, 0), 0.1)
	check(r["waiting"] and r["dir"] == Vector3.ZERO, "waiting after arrive")
	r = P.step(st, Vector3(0, 0, 0), 0.5)
	check(r["waiting"], "still waiting")
	r = P.step(st, Vector3(0, 0, 0), 0.6)
	check(not r["waiting"] and "depart" in _types(st), "departed")
	check((r["dir"] as Vector3).x > 0.9, "heading to point 1")


func test_per_point_waits() -> void:
	var st: Dictionary = _route("loop", [0.0, 2.0])
	check(not P.step(st, Vector3(0, 0, 0), 0.1)["waiting"], "no wait at 0")
	check(P.step(st, Vector3(10, 0, 0), 0.1)["waiting"], "wait at 1")


func test_interrupt_and_resume_nearest() -> void:
	var st: Dictionary = _route("loop")
	P.step(st, Vector3(0, 0, 0), 0.1)
	P.interrupt(st)
	check(P.step(st, Vector3(3, 0, 0), 0.1)["dir"] == Vector3.ZERO, "interrupted idle")
	P.resume(st, Vector3(9, 0, 8))
	var r: Dictionary = P.step(st, Vector3(9, 0, 8), 0.1)
	check(r["target"] == Vector3(10, 0, 10), "resumes at nearest point, got %s" % r["target"])


func test_zero_points() -> void:
	var st: Dictionary = P.create([] as Array[Vector3])
	var r: Dictionary = P.step(st, Vector3(1, 0, 1), 0.1)
	check(r["dir"] == Vector3.ZERO and r["arrived_index"] == -1 and P.is_done(st), "empty route inert")
	P.resume(st, Vector3.ZERO)


func test_single_point_arrives_once() -> void:
	var pts: Array[Vector3] = [Vector3(4, 0, 4)]
	var st: Dictionary = P.create(pts, {"mode": "loop", "wait": 1.0})
	var r: Dictionary = P.step(st, Vector3(0, 0, 0), 0.1)
	check((r["dir"] as Vector3).is_equal_approx(Vector3(1, 0, 1).normalized()), "walks to it")
	r = P.step(st, Vector3(4, 0, 4), 0.1)
	check(r["arrived_index"] == 0 and P.is_done(st), "arrive then done")
	check(P.step(st, Vector3(4, 0, 4), 0.1)["arrived_index"] == -1, "no repeat arrivals")


func test_duplicate_points_progress() -> void:
	var pts: Array[Vector3] = [Vector3(0, 0, 0), Vector3(0, 0, 0), Vector3(5, 0, 0)]
	var st: Dictionary = P.create(pts, {"mode": "once", "arrive_radius": 0.5})
	var seen: Array = []
	for p: Vector3 in [Vector3(0, 0, 0), Vector3(0, 0, 0), Vector3(5, 0, 0)]:
		seen.append(P.step(st, p, 0.1)["arrived_index"])
	check(seen == [0, 1, 2] and P.is_done(st), "duplicates take one step each %s" % str(seen))
