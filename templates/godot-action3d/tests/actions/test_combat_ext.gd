extends "res://tests/test_base.gd"
## combat_ext layered over real combat3d worlds.
const C3 := preload("res://scripts/combat/combat3d.gd")
const X := preload("res://scripts/actions/combat_ext.gd")


func _def(id: String, hp: int = 200) -> Dictionary:
	var hit: Dictionary = {"shape": {"type": "sphere", "r": 0.5}, "offset": [0.0, 1.0, 0.9]}
	return {
		"id": id, "maxHp": hp, "maxPoise": 1000, "block": {"arc": 180, "chip": 0.1, "parryWindow": 0},
		"actions": {"light": "slash", "heavy": "smash"},
		"moves": {
			"slash": {"startup": 2, "active": 2, "recovery": 4, "damage": 10, "hitstun": 10, "blockstun": 8, "poiseDamage": 1, "hitboxes": [hit]},
			"smash": {"startup": 2, "active": 2, "recovery": 4, "damage": 10, "hitstun": 10, "blockstun": 8, "poiseDamage": 1, "hitboxes": [hit],
				"heavy": {"chargeMax": 20, "minMult": 1.0, "maxMult": 2.0, "knockdown": true}},
		},
	}


## a at z=0 facing +z, b at z=1.2 facing back (hostile teams), optional third fighter c on team a2.
func _world(extra: bool = false) -> Dictionary:
	var fs: Array = [C3.create_fighter(_def("a"), {"team": "ta", "pos": [0.0, 0.0, 0.0], "yaw": 0.0}),
		C3.create_fighter(_def("b"), {"team": "tb", "pos": [0.0, 0.0, 1.2], "yaw": PI})]
	if extra:
		fs.append(C3.create_fighter(_def("c"), {"team": "ta", "pos": [3.0, 0.0, 0.0], "yaw": 0.0}))
	return C3.create_world({"fighters": fs, "groundY": 0.0, "seed": 3})


func _run(w: Dictionary, x: Dictionary, n: int, inputs: Dictionary = {}) -> Array:
	var all: Array = []
	for i in n:
		var ev: Array = C3.step(w, inputs if i == 0 else {})
		X.after_step(w, x, ev)
		all.append_array(ev)
	return all


func _count(w: Dictionary, type: String) -> int:
	var n: int = 0
	for e: Dictionary in w["events"]:
		if e["type"] == type:
			n += 1
	return n


func test_heal_caps_and_dead() -> void:
	var w: Dictionary = _world()
	var a: Dictionary = C3.fighter_of(w, "a")
	a["hp"] = 150.0
	check(X.heal(w, "a", 30.0) == 30.0 and a["hp"] == 180.0, "heal 30")
	check(X.heal(w, "a", 50.0) == 20.0 and a["hp"] == 200.0, "caps at maxHp, reports actual")
	check(X.heal(w, "a", 5.0) == 0.0, "full hp heals nothing")
	var b: Dictionary = C3.fighter_of(w, "b")
	b["hp"] = 0.0
	C3._die(w, b, "a")
	check(X.heal(w, "b", 10.0) == 0.0 and b["hp"] == 0.0, "dead not healed")
	var heals: Array = w["events"].filter(func(e: Dictionary) -> bool: return e["type"] == "heal")
	check(heals.size() == 2 and heals[1]["amount"] == 20.0, "heal events carry actual amount")


func test_regen_ticks() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext()
	X.install_statuses(w, x)
	check(w["statuses"].has("regen") and w["statuses"].has("might") and w["statuses"].has("ward") and w["statuses"].has("haste"), "defs installed")
	var a: Dictionary = C3.fighter_of(w, "a")
	a["hp"] = 100.0
	check(X.buff(w, "a", "regen", 100), "buff applies")
	_run(w, x, 65)
	check(a["hp"] == 104.0, "regen heals 2 every 30 frames: got %s" % a["hp"])
	check(not X.buff(w, "a", "nonexistent"), "unknown buff fails")


func test_haste_speeds_move() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext()
	X.install_statuses(w, x)
	check(C3.speed_mult(w, C3.fighter_of(w, "a")) == 1.0, "baseline speed")
	X.buff(w, "a", "haste")
	check(C3.speed_mult(w, C3.fighter_of(w, "a")) == 1.4, "haste 1.4x")


func test_might_adds_damage() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext()
	X.install_statuses(w, x)
	X.buff(w, "a", "might")
	_run(w, x, 8, {"a": {"action": "light"}})
	var b: Dictionary = C3.fighter_of(w, "b")
	check(b["hp"] == 185.0, "10 + 50%% extra = 15 damage, hp %s" % b["hp"])
	check(C3.fighter_of(w, "a")["dealt"] == 15.0, "dealt tracks extra")


func test_ward_refunds_damage() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext()
	X.install_statuses(w, x)
	X.buff(w, "b", "ward")
	_run(w, x, 8, {"a": {"action": "light"}})
	var b: Dictionary = C3.fighter_of(w, "b")
	check(b["hp"] == 195.0 and b["taken"] == 5.0, "ward halves damage: hp %s taken %s" % [b["hp"], b["taken"]])


func test_heavy_charge_scales_damage_and_knocks_down() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext()
	X.begin_charge(x, "a")
	_run(w, x, 40)
	check(X.charge_mult(w, x, "a", "smash") == 2.0, "full charge capped at maxMult")
	check(X.release_charge(w, x, "a", "smash"), "release starts the move")
	_run(w, x, 8)
	var b: Dictionary = C3.fighter_of(w, "b")
	check(b["hp"] == 180.0, "2x damage: hp %s" % b["hp"])
	check(b["state"] == "down" and _count(w, "knockdown") == 1, "heavy knocks down, state %s" % b["state"])


func test_heavy_partial_charge_and_non_heavy_move() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext()
	X.begin_charge(x, "a")
	_run(w, x, 10)
	check(X.charge_mult(w, x, "a", "smash") == 1.5, "half charge -> 1.5x")
	check(not X.release_charge(w, x, "a", "slash"), "move without heavy block rejected")
	check(X.release_charge(w, x, "a", "smash"), "release")
	_run(w, x, 8)
	check(C3.fighter_of(w, "b")["hp"] == 185.0, "1.5x damage")


func test_blocked_heavy_does_not_knock_down() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext()
	X.begin_charge(x, "a")
	_run(w, x, 20)
	X.release_charge(w, x, "a", "smash")
	for i in 8:
		var ev: Array = C3.step(w, {"b": {"block": true}})
		X.after_step(w, x, ev)
	check(_count(w, "block") == 1 and _count(w, "knockdown") == 0, "blocked: no knockdown")
	check(C3.fighter_of(w, "b")["state"] != "down", "victim not down")


func test_knockdown_getup_invulnerable_then_idle() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext({"getupFrames": 10})
	var b: Dictionary = C3.fighter_of(w, "b")
	check(X.knock_down(w, x, "b", 20), "knock down")
	_run(w, x, 3, {"a": {"action": "light"}})
	_run(w, x, 6)
	check(b["hp"] == 200.0 and _count(w, "hit") == 0, "no damage while down")
	check(b["state"] == "down", "still down")
	_run(w, x, 15)
	check(b["state"] == "getup" and _count(w, "getup") == 1, "getup phase, state %s" % b["state"])
	_run(w, x, 12)
	check(b["state"] == "idle" and not b["def"].has("hurtboxes"), "back to idle, hurtboxes restored")
	_run(w, x, 8, {"a": {"action": "light"}})
	check(b["hp"] == 190.0, "vulnerable again")


func test_stun_meter_to_dizzy_and_recover() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext({"stunPerDamage": 5.0, "dizzyFrames": 40})
	for i in 2:
		_run(w, x, 12, {"a": {"action": "light"}})
	var b: Dictionary = C3.fighter_of(w, "b")
	check(_count(w, "dizzy") == 1, "dizzy after 2 hits of 10 dmg x5 = 100")
	check(b["state"] == "dizzy", "state dizzy, got %s" % b["state"])
	check(X.stun_meter(x, "b") < 100.0, "meter reset")
	_run(w, x, 45)
	check(b["state"] == "idle" and _count(w, "recover") == 1, "recovers to idle")


func test_stun_meter_decays() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext({"stunDelay": 20, "stunDecay": 1.0})
	_run(w, x, 8, {"a": {"action": "light"}})
	var m0: float = X.stun_meter(x, "b")
	check(m0 == 20.0, "10 dmg * 2 = 20, got %s" % m0)
	_run(w, x, 30)
	check(X.stun_meter(x, "b") < m0, "meter decayed")


func test_grab_beats_block_then_throws() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext({"holdFrames": 10, "pinDistance": 1.0, "throwDamage": 12.0})
	C3.step(w, {"b": {"block": true}})
	check(C3.fighter_of(w, "b")["state"] == "block", "victim blocking")
	check(X.try_grab(w, x, "a", 2.0, 90.0) == "b", "grab lands through block")
	var a: Dictionary = C3.fighter_of(w, "a")
	var b: Dictionary = C3.fighter_of(w, "b")
	check(a["state"] == "grabbing" and b["state"] == "grabbed", "grab states")
	_run(w, x, 4)
	check(absf(float(b["pos"][2]) - 1.0) < 1e-6, "victim pinned in front")
	_run(w, x, 8)
	check(_count(w, "throw") == 1 and b["hp"] == 188.0, "throw damage, hp %s" % b["hp"])
	check(b["state"] == "down" and float(b["kb"][2]) > 0.0 or float(b["pos"][2]) > 1.0, "thrown away and knocked down")
	check(a["state"] == "idle", "attacker free")


func test_grab_range_cone_and_friendly() -> void:
	var w: Dictionary = _world(true)
	var x: Dictionary = X.create_ext()
	check(X.try_grab(w, x, "a", 0.5, 90.0) == null, "out of reach")
	var b: Dictionary = C3.fighter_of(w, "b")
	b["pos"] = [0.0, 0.0, -1.0]
	check(X.try_grab(w, x, "a", 2.0, 90.0) == null, "behind attacker is outside the cone")
	C3.fighter_of(w, "c")["pos"] = [0.0, 0.0, 0.8]
	check(X.try_grab(w, x, "a", 2.0, 360.0) == "b", "teammate ignored, enemy grabbed with wide cone")


func test_grab_escape_by_mashing() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext({"holdFrames": 100, "escapeMash": 3})
	X.try_grab(w, x, "a", 2.0, 90.0)
	check(not X.mash(w, x, "b") and not X.mash(w, x, "b"), "not yet")
	check(X.mash(w, x, "b"), "third press escapes")
	check(C3.fighter_of(w, "a")["state"] == "idle" and C3.fighter_of(w, "b")["state"] == "idle", "both free")
	check(_count(w, "escape") == 1 and X.mash(w, x, "b") == false, "escape event once")


func test_set_invulnerable_parks_and_restores_and_waits_for_getup() -> void:
	var w: Dictionary = _world()
	var x: Dictionary = X.create_ext({"getupFrames": 10})
	var b: Dictionary = C3.fighter_of(w, "b")
	X.set_invulnerable(x, b, true)
	_run(w, x, 8, {"a": {"action": "light"}})
	check(b["hp"] == 200.0, "no damage while invulnerable")
	X.set_invulnerable(x, b, false)
	check(not b["def"].has("hurtboxes"), "hurtboxes restored")
	_run(w, x, 8, {"a": {"action": "light"}})
	check(b["hp"] == 190.0, "hittable again")
	X.knock_down(w, x, "b", 20)
	X.set_invulnerable(x, b, false)
	check(b["def"].has("hurtboxes"), "turning it off does not cut a knockdown short")
	_run(w, x, 35)
	check(b["state"] == "idle" and not b["def"].has("hurtboxes"), "getup still ends it")
