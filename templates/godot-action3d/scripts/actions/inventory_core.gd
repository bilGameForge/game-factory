extends RefCounted
## Inventory, ground items, use, grab/carry and throw (pure, deterministic, no Node/scene dependency).
## Catalog: interaction.pick-up / drop / use-item / grab / throw, offense.thrown.
##
## Data shapes (plain Dictionaries/Arrays, like combat3d):
##   defs = {item_id: {name, stack, use?: {heal, status, duration, consume}, carry?: {mass},
##                     throw?: {damage, speed, arc, knockback, kind: "arc"}}}
##   inv = create_inventory(n) -> {slots: [{item, count} | null], held: null | {item, entity_id}, events: []}
##   ground = create_ground() -> {items: [{id, item, count, pos: Vector3}], next_id}
## Every operation appends {"type": ...} events to inv["events"].
##
## The module does not know combat. use() returns effects and the caller applies them:
##   var r := Inv.use(inv, defs, slot)
##   if r["ok"]:
##       fighter["hp"] = minf(fighter["maxHp"], fighter["hp"] + r["effects"]["heal"])
##       if r["effects"]["status"] != "":
##           combat3d.apply_status(world, f, r["effects"]["status"], {"duration": r["effects"]["duration"]})
## Throwing: world["projectiles"] gets the spec via
##   combat3d.spawn_projectile(world, null, Inv.throw_spec(inv, defs, origin, yaw, pitch, owner_id, team), null)
## (owner null on purpose: spec carries world-space pos/dir plus owner/team, so no yaw rotation is applied).

const DT: float = 1.0 / 60.0


static func create_inventory(slots: int) -> Dictionary:
	var s: Array = []
	for i in maxi(slots, 0):
		s.append(null)
	return {"slots": s, "held": null, "events": []}


static func create_ground() -> Dictionary:
	return {"items": [], "next_id": 1}


static func add_ground_item(ground: Dictionary, item: String, count: int, pos: Vector3) -> int:
	## Spawns a world item (merging is not done: each drop is its own pile). Returns its id.
	var id: int = ground["next_id"]
	ground["next_id"] += 1
	ground["items"].append({"id": id, "item": item, "count": count, "pos": pos})
	return id


static func _stack_max(defs: Dictionary, item: String) -> int:
	var d = defs.get(item)
	return maxi(1, int(d.get("stack", 1))) if d is Dictionary else 1


static func _find_ground(ground: Dictionary, id: int) -> int:
	for i in ground["items"].size():
		if ground["items"][i]["id"] == id:
			return i
	return -1


static func count_of(inv: Dictionary, item: String) -> int:
	var n: int = 0
	for s in inv["slots"]:
		if s != null and s["item"] == item:
			n += int(s["count"])
	return n


## Nearest ground item id within radius of pos, or "" when none.
static func nearest_pickup(ground: Dictionary, pos: Vector3, radius: float):
	var best = ""
	var bd: float = radius * radius
	for g in ground["items"]:
		var d: float = (g["pos"] as Vector3).distance_squared_to(pos)
		if d <= bd and (best is String or d < bd or g["id"] < best):
			bd = d
			best = g["id"]
	return best


## Adds up to `count` of item to inv (existing stacks first, then empty slots). Returns how many were added.
static func add_item(inv: Dictionary, defs: Dictionary, item: String, count: int) -> int:
	var left: int = count
	var mx: int = _stack_max(defs, item)
	for s in inv["slots"]:
		if left <= 0:
			break
		if s != null and s["item"] == item and s["count"] < mx:
			var t: int = mini(left, mx - int(s["count"]))
			s["count"] += t
			left -= t
	for i in inv["slots"].size():
		if left <= 0:
			break
		if inv["slots"][i] == null:
			var t: int = mini(left, mx)
			inv["slots"][i] = {"item": item, "count": t}
			left -= t
	return count - left


static func pick_up(inv: Dictionary, ground: Dictionary, defs: Dictionary, entity_id: int) -> Dictionary:
	var gi: int = _find_ground(ground, entity_id)
	if gi < 0:
		return {"ok": false, "error": "not found"}
	var g: Dictionary = ground["items"][gi]
	var added: int = add_item(inv, defs, g["item"], int(g["count"]))
	if added <= 0:
		return {"ok": false, "error": "full"}
	g["count"] -= added
	var rest: int = g["count"]
	if rest <= 0:
		ground["items"].remove_at(gi)
	inv["events"].append({"type": "pickup", "item": g["item"], "count": added, "remaining": maxi(rest, 0)})
	return {"ok": true, "item": g["item"], "count": added, "remaining": maxi(rest, 0)}


static func drop(inv: Dictionary, ground: Dictionary, slot: int, count: int, pos: Vector3) -> Dictionary:
	if slot < 0 or slot >= inv["slots"].size() or inv["slots"][slot] == null:
		return {"ok": false, "error": "empty"}
	var s: Dictionary = inv["slots"][slot]
	var n: int = clampi(count, 1, int(s["count"]))
	var item: String = s["item"]
	s["count"] -= n
	if s["count"] <= 0:
		inv["slots"][slot] = null
	var id: int = add_ground_item(ground, item, n, pos)
	inv["events"].append({"type": "drop", "item": item, "count": n})
	return {"ok": true, "id": id, "count": n}


## Consumes one of the slot's item (unless use.consume == false). Caller applies the returned effects.
static func use(inv: Dictionary, defs: Dictionary, slot: int) -> Dictionary:
	if slot < 0 or slot >= inv["slots"].size() or inv["slots"][slot] == null:
		return {"ok": false, "error": "empty"}
	var s: Dictionary = inv["slots"][slot]
	var d = defs.get(s["item"])
	var u = d.get("use") if d is Dictionary else null
	if not (u is Dictionary):
		return {"ok": false, "error": "not usable"}
	var item: String = s["item"]
	if bool(u.get("consume", true)):
		s["count"] -= 1
		if s["count"] <= 0:
			inv["slots"][slot] = null
	var fx: Dictionary = {"heal": float(u.get("heal", 0.0)), "status": str(u.get("status", "")), "duration": int(u.get("duration", 0))}
	inv["events"].append({"type": "use", "item": item, "effects": fx})
	return {"ok": true, "effects": fx}


## Picks a carryable world object into the hands. `source` is a ground ({items}) with entity_id = ground item id
## (one unit is taken), or an entity Dictionary {item, id} that the caller removes itself.
static func grab(inv: Dictionary, source: Dictionary, defs: Dictionary, entity_id: int) -> Dictionary:
	if inv["held"] != null:
		return {"ok": false, "error": "hands full"}
	var item: String = ""
	var gi: int = -1
	if source.has("items"):
		gi = _find_ground(source, entity_id)
		if gi < 0:
			return {"ok": false, "error": "not found"}
		item = source["items"][gi]["item"]
	else:
		item = str(source.get("item", ""))
	var d = defs.get(item)
	if not (d is Dictionary) or not (d.get("carry") is Dictionary):
		return {"ok": false, "error": "not carryable"}
	if gi >= 0:
		source["items"][gi]["count"] -= 1
		if source["items"][gi]["count"] <= 0:
			source["items"].remove_at(gi)
	inv["held"] = {"item": item, "entity_id": entity_id}
	inv["events"].append({"type": "grab", "item": item, "entity_id": entity_id})
	return {"ok": true, "item": item}


## Puts the held object on the ground at pos.
static func release(inv: Dictionary, ground: Dictionary, pos: Vector3) -> Dictionary:
	if inv["held"] == null:
		return {"ok": false, "error": "empty"}
	var item: String = inv["held"]["item"]
	inv["held"] = null
	var id: int = add_ground_item(ground, item, 1, pos)
	inv["events"].append({"type": "release", "item": item})
	return {"ok": true, "id": id}


## Direction for yaw (about +Y, forward = +Z at 0, like combat3d.forward) and pitch (up positive).
static func throw_dir(yaw: float, pitch: float) -> Vector3:
	return Vector3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))


## Clears held and returns a projectile spec for combat3d.spawn_projectile (owner null form: world pos/dir, owner/team keys).
## Returns {} when nothing throwable is held.
static func throw_spec(inv: Dictionary, defs: Dictionary, origin: Vector3, yaw: float, pitch: float, owner_id = null, team = null) -> Dictionary:
	if inv["held"] == null:
		return {}
	var item: String = inv["held"]["item"]
	var d = defs.get(item)
	var t = d.get("throw") if d is Dictionary else null
	if not (t is Dictionary):
		return {}
	inv["held"] = null
	var dir: Vector3 = throw_dir(yaw, pitch)
	var kb = t.get("knockback", [0.0, 0.0, 2.0])
	if kb is float or kb is int:
		kb = [0.0, 0.0, float(kb)]
	inv["events"].append({"type": "throw", "item": item})
	return {
		"kind": "arc", "pos": [origin.x, origin.y, origin.z], "dir": [dir.x, dir.y, dir.z],
		"speed": float(t.get("speed", 12.0)), "gravity": float(t.get("arc", 20.0)),
		"radius": float(t.get("radius", 0.25)), "life": int(t.get("life", 120)), "pierce": 0,
		"owner": owner_id, "team": team, "item": item,
		"hit": {"damage": float(t.get("damage", 0.0)), "knockback": [float(kb[0]), float(kb[1]), float(kb[2])], "hitstun": int(t.get("hitstun", 12))},
	}


## Preview path using the same integration as combat3d projectiles (gravity, then move). Returns Array of Vector3.
static func simulate_throw(spec: Dictionary, steps: int, dt: float = DT) -> Array:
	var p: Array = spec["pos"]
	var d: Array = spec["dir"]
	var sp: float = float(spec.get("speed", 10.0))
	var pos := Vector3(p[0], p[1], p[2])
	var vel := Vector3(d[0], d[1], d[2]).normalized() * sp
	var g: float = float(spec.get("gravity", 0.0))
	var out: Array = [pos]
	for i in steps:
		vel.y -= g * dt
		pos += vel * dt
		out.append(pos)
	return out
