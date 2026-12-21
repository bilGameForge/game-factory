extends "res://tests/test_base.gd"
const Inv := preload("res://scripts/actions/inventory_core.gd")
const Combat := preload("res://scripts/combat/combat3d.gd")

const DEFS: Dictionary = {
	"coin": {"name": "Coin", "stack": 10},
	"potion": {"name": "Potion", "stack": 3, "use": {"heal": 25.0, "status": "regen", "duration": 120}},
	"torch": {"name": "Torch", "stack": 1, "use": {"heal": 0.0, "consume": false}},
	"rock": {"name": "Rock", "stack": 1, "carry": {"mass": 5.0}, "throw": {"damage": 12.0, "speed": 14.0, "arc": 9.8, "knockback": [0.0, 0.0, 2.0], "kind": "arc"}},
	"sword": {"name": "Sword", "stack": 1},
}


func test_pick_up_fills_stacks_then_empty_slots() -> void:
	var inv: Dictionary = Inv.create_inventory(2)
	var g: Dictionary = Inv.create_ground()
	var a: int = Inv.add_ground_item(g, "coin", 8, Vector3.ZERO)
	var b: int = Inv.add_ground_item(g, "coin", 7, Vector3.ZERO)
	check(Inv.pick_up(inv, g, DEFS, a)["ok"], "first pickup")
	check(Inv.pick_up(inv, g, DEFS, b)["ok"], "second pickup")
	check(inv["slots"][0]["count"] == 10 and inv["slots"][1]["count"] == 5, "stack 10 then 5: " + str(inv["slots"]))
	check(g["items"].is_empty(), "ground empty")


func test_partial_pickup_leaves_remainder_and_full_errors() -> void:
	var inv: Dictionary = Inv.create_inventory(1)
	var g: Dictionary = Inv.create_ground()
	var a: int = Inv.add_ground_item(g, "coin", 14, Vector3.ZERO)
	var r: Dictionary = Inv.pick_up(inv, g, DEFS, a)
	check(r["ok"] and r["count"] == 10 and r["remaining"] == 4, "partial " + str(r))
	check(g["items"].size() == 1 and g["items"][0]["count"] == 4, "remainder on ground")
	var r2: Dictionary = Inv.pick_up(inv, g, DEFS, a)
	check(not r2["ok"] and r2["error"] == "full", "full error")
	check(not Inv.pick_up(inv, g, DEFS, 999)["ok"], "unknown id fails")


func test_nearest_pickup() -> void:
	var g: Dictionary = Inv.create_ground()
	check(Inv.nearest_pickup(g, Vector3.ZERO, 2.0) == "", "none on empty ground")
	var far: int = Inv.add_ground_item(g, "coin", 1, Vector3(1.8, 0, 0))
	var near: int = Inv.add_ground_item(g, "coin", 1, Vector3(0.5, 0, 0))
	check(Inv.nearest_pickup(g, Vector3.ZERO, 2.0) == near, "nearest wins")
	check(Inv.nearest_pickup(g, Vector3.ZERO, 0.2) == "", "outside radius")
	check(far != near, "ids unique")


func test_drop_partial_and_all() -> void:
	var inv: Dictionary = Inv.create_inventory(2)
	Inv.add_item(inv, DEFS, "coin", 6)
	var g: Dictionary = Inv.create_ground()
	var r: Dictionary = Inv.drop(inv, g, 0, 2, Vector3(1, 0, 1))
	check(r["ok"] and inv["slots"][0]["count"] == 4 and g["items"][0]["count"] == 2, "drop 2")
	Inv.drop(inv, g, 0, 99, Vector3.ZERO)
	check(inv["slots"][0] == null and g["items"][1]["count"] == 4, "drop clamps to available, clears slot")
	check(Inv.drop(inv, g, 0, 1, Vector3.ZERO)["error"] == "empty", "empty slot")
	check(Inv.drop(inv, g, 7, 1, Vector3.ZERO)["error"] == "empty", "bad slot")


func test_use_consumes_and_returns_effects() -> void:
	var inv: Dictionary = Inv.create_inventory(2)
	Inv.add_item(inv, DEFS, "potion", 2)
	var r: Dictionary = Inv.use(inv, DEFS, 0)
	check(r["ok"] and r["effects"]["heal"] == 25.0 and r["effects"]["status"] == "regen" and r["effects"]["duration"] == 120, "effects " + str(r))
	check(inv["slots"][0]["count"] == 1, "one consumed")
	Inv.use(inv, DEFS, 0)
	check(inv["slots"][0] == null, "slot cleared at zero")
	check(Inv.use(inv, DEFS, 0)["error"] == "empty", "empty error")


func test_use_errors_and_non_consumable() -> void:
	var inv: Dictionary = Inv.create_inventory(2)
	Inv.add_item(inv, DEFS, "sword", 1)
	Inv.add_item(inv, DEFS, "torch", 1)
	check(Inv.use(inv, DEFS, 0)["error"] == "not usable", "sword not usable")
	check(Inv.use(inv, DEFS, 1)["ok"] and inv["slots"][1]["count"] == 1, "consume=false keeps item")


func test_grab_requires_carryable_and_empty_hands() -> void:
	var inv: Dictionary = Inv.create_inventory(1)
	var g: Dictionary = Inv.create_ground()
	var sw: int = Inv.add_ground_item(g, "sword", 1, Vector3.ZERO)
	var rk: int = Inv.add_ground_item(g, "rock", 2, Vector3.ZERO)
	check(Inv.grab(inv, g, DEFS, sw)["error"] == "not carryable", "sword not carryable")
	check(Inv.grab(inv, g, DEFS, rk)["ok"] and inv["held"]["item"] == "rock", "rock grabbed")
	check(g["items"].size() == 2 and g["items"][1]["count"] == 1, "one unit taken from pile")
	check(Inv.grab(inv, g, DEFS, rk)["error"] == "hands full", "hands full")


func test_grab_entity_and_release() -> void:
	var inv: Dictionary = Inv.create_inventory(1)
	var g: Dictionary = Inv.create_ground()
	check(Inv.grab(inv, {"item": "rock", "id": 5}, DEFS, 5)["ok"], "grab entity dict")
	var r: Dictionary = Inv.release(inv, g, Vector3(2, 0, 3))
	check(r["ok"] and inv["held"] == null and g["items"][0]["item"] == "rock" and g["items"][0]["pos"] == Vector3(2, 0, 3), "release to ground")
	check(Inv.release(inv, g, Vector3.ZERO)["error"] == "empty", "nothing to release")


func test_throw_spec_clears_held_and_has_combat_keys() -> void:
	var inv: Dictionary = Inv.create_inventory(1)
	check(Inv.throw_spec(inv, DEFS, Vector3.ZERO, 0.0, 0.0).is_empty(), "nothing held -> {}")
	Inv.grab(inv, {"item": "rock", "id": 1}, DEFS, 1)
	var s: Dictionary = Inv.throw_spec(inv, DEFS, Vector3(0, 1, 0), 0.0, 0.0, "a", "red")
	check(inv["held"] == null, "held cleared")
	check(s["kind"] == "arc" and s["gravity"] == 9.8 and s["speed"] == 14.0 and s["hit"]["damage"] == 12.0, "spec fields")
	check(s["pos"] == [0.0, 1.0, 0.0] and absf(s["dir"][2] - 1.0) < 1e-6, "pos/dir arrays, yaw 0 faces +Z")
	Inv.grab(inv, {"item": "sword", "id": 2}, DEFS, 2)
	check(inv["held"] == null, "sword never held")


func test_throw_dir_yaw_and_pitch() -> void:
	var d: Vector3 = Inv.throw_dir(PI / 2.0, 0.0)
	check(absf(d.x - 1.0) < 1e-6 and absf(d.z) < 1e-6, "yaw 90 -> +X")
	var u: Vector3 = Inv.throw_dir(0.0, PI / 2.0)
	check(absf(u.y - 1.0) < 1e-6, "pitch up")


func test_simulate_throw_arcs_down() -> void:
	var inv: Dictionary = Inv.create_inventory(1)
	Inv.grab(inv, {"item": "rock", "id": 1}, DEFS, 1)
	var s: Dictionary = Inv.throw_spec(inv, DEFS, Vector3(0, 1, 0), 0.0, 0.5)
	var path: Array = Inv.simulate_throw(s, 120)
	check(path.size() == 121, "steps+1 points")
	var peak: float = 0.0
	for p: Vector3 in path:
		peak = maxf(peak, p.y)
	check(peak > 1.5 and (path[120] as Vector3).y < peak, "rises then falls")
	check((path[120] as Vector3).z > 5.0, "travels forward")


func test_thrown_item_damages_fighter_in_combat3d() -> void:
	var w: Dictionary = Combat.create_world({"fighters": [
		Combat.create_fighter({"id": "a", "team": "red", "maxHp": 100, "moves": {}}, {"pos": [0, 0, 0]}),
		Combat.create_fighter({"id": "b", "team": "blue", "maxHp": 100, "moves": {}}, {"pos": [0, 0, 6]}),
	]})
	var inv: Dictionary = Inv.create_inventory(1)
	Inv.grab(inv, {"item": "rock", "id": 1}, DEFS, 1)
	var spec: Dictionary = Inv.throw_spec(inv, DEFS, Vector3(0, 1.0, 0.5), 0.0, 0.0, "a", "red")
	var p: Dictionary = Combat.spawn_projectile(w, null, spec, null)
	check(p["hit"]["damage"] == 12.0 and p["gravity"] == 9.8, "projectile spawned from spec")
	var b: Dictionary = Combat.fighter_of(w, "b")
	for i in 120:
		Combat.step(w, {})
		if b["hp"] < 100.0:
			break
	check(b["hp"] < 100.0, "target hp dropped: %s" % str(b["hp"]))
	check(Combat.fighter_of(w, "a")["hp"] == 100.0, "thrower unharmed")
