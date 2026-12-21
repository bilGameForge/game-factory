extends "res://tests/test_base.gd"
const I := preload("res://scripts/actions/interact_core.gd")


func _w() -> Dictionary:
	return I.create_world()


func _run(w: Dictionary, secs: float) -> void:
	for _i in range(int(secs * 60.0)):
		I.step(w, 1.0 / 60.0)


func _types(w: Dictionary) -> Array:
	return (w["events"] as Array).map(func(e: Dictionary) -> String: return e["type"])


func test_focus_nearest_and_cone() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "far", "kind": "prop", "pos": Vector3(0, 0, -1.8), "radius": 0.2})
	I.add(w, {"id": "near", "kind": "prop", "pos": Vector3(0, 0, -1.0), "radius": 0.2})
	I.add(w, {"id": "behind", "kind": "prop", "pos": Vector3(0, 0, 0.5), "radius": 0.2})
	check(I.focus(w, Vector3.ZERO, 0.0, 2.0, 90.0) == "near", "nearest in front")
	check(I.focus(w, Vector3.ZERO, PI, 2.0, 90.0) == "behind", "yaw PI faces +Z")
	check(I.focus(w, Vector3.ZERO, PI / 2.0, 1.0, 40.0) == "", "nothing at -X within reach")
	check(I.focus(w, Vector3(50, 0, 0), 0.0) == "", "out of reach")


func test_focus_ignores_disabled_and_tie_by_angle() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "off", "kind": "prop", "pos": Vector3(0, 0, -1), "radius": 0.1, "disabled": true})
	check(I.focus(w, Vector3.ZERO, 0.0) == "", "disabled ignored")
	I.add(w, {"id": "side", "kind": "prop", "pos": Vector3(-1, 0, -1).normalized() * 1.5, "radius": 0.1})
	I.add(w, {"id": "ahead", "kind": "prop", "pos": Vector3(0, 0, -1.5), "radius": 0.1})
	check(I.focus(w, Vector3.ZERO, 0.0, 2.0, 120.0) == "ahead", "equal distance: smaller angle wins")


func test_door_opens_and_blocks_until_open() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "d", "kind": "door", "pos": Vector3.ZERO, "speed": 1.0})
	check(I.blocking(w, "d"), "closed blocks")
	var r: Dictionary = I.interact(w, {"id": "p"}, "d")
	check(r["ok"] and r["op"] == "open", "opens")
	_run(w, 0.5)
	check(I.blocking(w, "d"), "half open still blocks")
	_run(w, 0.6)
	check(not I.blocking(w, "d"), "open does not block")
	check("opened" in _types(w), "opened event")
	check(I.get_obj(w, "d")["state"] == "open", "state open")


func test_door_toggle_close() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "d", "kind": "door", "state": "open"})
	check(not I.blocking(w, "d"), "starts open")
	var r: Dictionary = I.interact(w, {"id": "p"}, "d")
	check(r["op"] == "close", "second use closes")
	_run(w, 1.0)
	check(I.get_obj(w, "d")["state"] == "closed" and "closed" in _types(w), "closed + event")
	check(not I.close(w, "d"), "close on closed is no-op")


func test_locked_door_needs_key() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "d", "kind": "door", "locked": true, "key": "red"})
	var r: Dictionary = I.interact(w, {"id": "p", "keys": ["blue"]}, "d")
	check(not r["ok"] and r["error"] == "locked", "wrong key fails")
	check(I.get_obj(w, "d")["state"] == "closed", "still closed")
	r = I.interact(w, {"id": "p", "keys": ["red"]}, "d")
	check(r["ok"] and r["op"] == "unlock_open", "key unlocks")
	check(not I.get_obj(w, "d")["locked"] and "unlocked" in _types(w), "unlocked event")
	var w2: Dictionary = _w()
	I.add(w2, {"id": "d", "kind": "door", "locked": true, "key": "red"})
	var cb: Callable = func(k: String) -> bool: return k == "red"
	check(I.interact(w2, {"id": "p", "has_item": cb}, "d")["ok"], "Callable has_item works")
	var w3: Dictionary = _w()
	I.add(w3, {"id": "d", "kind": "door", "locked": true})
	check(not I.interact(w3, {"id": "p", "keys": [""]}, "d")["ok"], "keyless lock never opens by interact")


func test_door_auto_close() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "d", "kind": "door", "speed": 4.0, "autoClose": 1.0})
	I.open(w, "d")
	_run(w, 0.5)
	check(I.get_obj(w, "d")["state"] == "open", "open before timer")
	_run(w, 1.0)
	check(I.get_obj(w, "d")["state"] in ["closing", "closed"], "auto closing")
	_run(w, 0.5)
	check(I.get_obj(w, "d")["state"] == "closed", "auto closed")
	check(_types(w).count("closed") == 1, "one closed event")


func test_lever_drives_doors_and_props() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "d", "kind": "door", "locked": true, "key": "k"})
	I.add(w, {"id": "bell", "kind": "prop", "message": "ding"})
	I.add(w, {"id": "l", "kind": "lever", "targets": ["d", "bell", "missing"]})
	var r: Dictionary = I.interact(w, {"id": "p"}, "l")
	check(r["ok"] and r["on"], "lever on")
	check(I.get_obj(w, "d")["state"] == "opening", "door opening")
	var use: Array = (w["events"] as Array).filter(func(e: Dictionary) -> bool: return e["type"] == "use")
	check(use.size() == 1 and use[0]["message"] == "ding", "prop use event")
	r = I.interact(w, {"id": "p"}, "l")
	check(not r["on"] and I.get_obj(w, "d")["state"] == "closing", "off closes door")


func test_lever_one_shot() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "l", "kind": "switch", "oneShot": true})
	check(I.interact(w, {}, "l")["ok"], "first ok")
	var r: Dictionary = I.interact(w, {}, "l")
	check(not r["ok"] and r["error"] == "used" and I.get_obj(w, "l")["on"], "second refused, stays on")


func test_chest_loot_once() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "c", "kind": "chest", "loot": ["gold", "potion"]})
	var r: Dictionary = I.interact(w, {"id": "p"}, "c")
	check(r["ok"] and r["loot"] == ["gold", "potion"], "loot handed out")
	check(I.get_obj(w, "c")["open"], "chest open")
	r = I.interact(w, {"id": "p"}, "c")
	check(not r["ok"] and r["error"] == "empty", "no second loot")


func test_prop_missing_and_disabled() -> void:
	var w: Dictionary = _w()
	I.add(w, {"id": "s", "kind": "prop", "message": "hi"})
	var r: Dictionary = I.interact(w, {"id": "p"}, "s")
	check(r["ok"] and r["op"] == "use" and _types(w) == ["use"], "prop use")
	check(I.interact(w, {}, "nope")["error"] == "not_found", "unknown id")
	I.get_obj(w, "s")["disabled"] = true
	check(I.interact(w, {}, "s")["error"] == "disabled", "disabled refused")
