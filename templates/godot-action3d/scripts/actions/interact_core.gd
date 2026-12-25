extends RefCounted
## Generic interaction (interaction.interact) and openables (interaction.open): doors, levers/switches, chests, props.
## Pure and deterministic: state is plain Dictionaries/Arrays, events are appended to world["events"] as {"type", ...}.
## Yaw convention (Godot): forward = -Z rotated about +Y by yaw, i.e. Vector3(-sin(yaw), 0, -cos(yaw)); yaw 0 faces -Z.
## Objects: {id, kind: door|lever|switch|chest|prop, pos: Vector3, radius, yaw?, disabled?, ...kind fields}
##   door:  state closed|opening|open|closing, openness 0..1, speed (openness/s), locked, key (item id), autoClose (s)
##   lever: on, targets [ids] (doors open/close, props "use"), oneShot
##   chest: open, loot [item ids] (handed out once)    prop: message?
## Usage: var w = Interact.create_world(); Interact.add(w, {...}); Interact.interact(w, actor, Interact.focus(...)); Interact.step(w, dt)

const BLOCK_OPENNESS: float = 0.9
const DEFAULT_SPEED: float = 2.0


static func create_world(opts: Dictionary = {}) -> Dictionary:
	return {"objects": [], "events": [], "frame": int(opts.get("frame", 0))}


static func add(world: Dictionary, obj: Dictionary) -> Dictionary:
	var o: Dictionary = obj.duplicate(true)
	o["pos"] = o.get("pos", Vector3.ZERO)
	o["yaw"] = float(o.get("yaw", 0.0))
	o["radius"] = float(o.get("radius", 1.0))
	o["disabled"] = bool(o.get("disabled", false))
	match String(o.get("kind", "prop")):
		"door":
			o["state"] = String(o.get("state", "closed"))
			o["openness"] = float(o.get("openness", 1.0 if o["state"] == "open" else 0.0))
			o["speed"] = float(o.get("speed", DEFAULT_SPEED))
			o["locked"] = bool(o.get("locked", false))
			o["autoClose"] = float(o.get("autoClose", 0.0))
			o["timer"] = 0.0
		"lever", "switch":
			o["on"] = bool(o.get("on", false))
			o["targets"] = o.get("targets", [])
			o["oneShot"] = bool(o.get("oneShot", false))
			o["used"] = false
		"chest":
			o["open"] = bool(o.get("open", false))
			o["loot"] = o.get("loot", [])
			o["looted"] = false
	(world["objects"] as Array).append(o)
	return o


static func get_obj(world: Dictionary, id: String) -> Dictionary:
	for o: Dictionary in world["objects"]:
		if o["id"] == id:
			return o
	return {}


static func _emit(world: Dictionary, type: String, data: Dictionary = {}) -> void:
	var e: Dictionary = data.duplicate()
	e["type"] = type
	e["frame"] = world["frame"]
	(world["events"] as Array).append(e)


static func forward(yaw: float) -> Vector3:
	return Vector3(-sin(yaw), 0.0, -cos(yaw))


## Best interactable id for an actor at pos facing yaw: nearest within reach (+ object radius) and inside the cone
## (full angle cone_deg centred on forward); ties on distance (within 1e-4) go to the smaller angle. "" if none.
static func focus(world: Dictionary, actor_pos: Vector3, actor_yaw: float, reach: float = 2.0, cone_deg: float = 120.0) -> String:
	var fwd: Vector3 = forward(actor_yaw)
	var half: float = deg_to_rad(cone_deg) * 0.5
	var best: String = ""
	var best_d: float = INF
	var best_a: float = INF
	for o: Dictionary in world["objects"]:
		if o["disabled"]:
			continue
		var delta: Vector3 = (o["pos"] as Vector3) - actor_pos
		delta.y = 0.0
		var d: float = delta.length()
		if d > reach + float(o["radius"]):
			continue
		var a: float = 0.0
		if d > 1e-6:
			a = acos(clampf(fwd.dot(delta / d), -1.0, 1.0))
		if a > half + 1e-6:
			continue
		if d < best_d - 1e-4 or (absf(d - best_d) <= 1e-4 and a < best_a):
			best = o["id"]
			best_d = d
			best_a = a
	return best


static func _has_key(actor: Dictionary, key: String) -> bool:
	if key == "":
		return false
	if actor.has("has_item") and actor["has_item"] is Callable:
		return bool((actor["has_item"] as Callable).call(key))
	return key in (actor.get("keys", []) as Array)


static func _fail(kind: String, err: String) -> Dictionary:
	return {"ok": false, "kind": kind, "op": "none", "error": err}


static func interact(world: Dictionary, actor: Dictionary, id: String) -> Dictionary:
	var o: Dictionary = get_obj(world, id)
	if o.is_empty():
		return _fail("", "not_found")
	var kind: String = o["kind"]
	if o["disabled"]:
		return _fail(kind, "disabled")
	var by: String = String(actor.get("id", ""))
	match kind:
		"door":
			var op: String = "open"
			if o["locked"]:
				if not _has_key(actor, String(o.get("key", ""))):
					_emit(world, "locked", {"id": id, "by": by})
					return _fail(kind, "locked")
				o["locked"] = false
				op = "unlock_open"
				_emit(world, "unlocked", {"id": id, "by": by})
			elif o["state"] == "open" or o["state"] == "opening":
				op = "close"
			if op == "close":
				close(world, id)
			else:
				open(world, id)
			return {"ok": true, "kind": kind, "op": op}
		"lever", "switch":
			if o["oneShot"] and o["used"]:
				return _fail(kind, "used")
			o["used"] = true
			o["on"] = not o["on"]
			_emit(world, "toggled", {"id": id, "on": o["on"], "by": by})
			for t: String in o["targets"]:
				var tgt: Dictionary = get_obj(world, t)
				if tgt.is_empty():
					continue
				if tgt["kind"] == "door":
					if o["on"]:
						tgt["locked"] = false
						open(world, t)
					else:
						close(world, t)
				elif tgt["kind"] == "prop":
					_use_prop(world, tgt, by)
			return {"ok": true, "kind": kind, "op": "toggle", "on": o["on"]}
		"chest":
			if o["looted"]:
				return _fail(kind, "empty")
			o["open"] = true
			o["looted"] = true
			var loot: Array = (o["loot"] as Array).duplicate()
			_emit(world, "opened", {"id": id, "by": by})
			_emit(world, "loot", {"id": id, "items": loot, "by": by})
			return {"ok": true, "kind": kind, "op": "open", "loot": loot}
		_:
			_use_prop(world, o, by)
			return {"ok": true, "kind": kind, "op": "use"}


static func _use_prop(world: Dictionary, o: Dictionary, by: String) -> void:
	var e: Dictionary = {"id": o["id"], "by": by}
	if o.has("message"):
		e["message"] = o["message"]
	_emit(world, "use", e)


## Direct API: start opening a door (ignores locks; use interact for key checks). Returns false if not a door or already open.
static func open(world: Dictionary, id: String) -> bool:
	var o: Dictionary = get_obj(world, id)
	if o.is_empty() or o["kind"] != "door" or o["state"] == "open" or o["state"] == "opening":
		return false
	o["state"] = "opening"
	o["timer"] = 0.0
	_emit(world, "opening", {"id": id})
	return true


static func close(world: Dictionary, id: String) -> bool:
	var o: Dictionary = get_obj(world, id)
	if o.is_empty() or o["kind"] != "door" or o["state"] == "closed" or o["state"] == "closing":
		return false
	o["state"] = "closing"
	_emit(world, "closing", {"id": id})
	return true


static func blocking(world: Dictionary, id: String) -> bool:
	var o: Dictionary = get_obj(world, id)
	return not o.is_empty() and o["kind"] == "door" and float(o["openness"]) < BLOCK_OPENNESS


static func step(world: Dictionary, dt: float) -> void:
	world["frame"] = int(world["frame"]) + 1
	for o: Dictionary in world["objects"]:
		if o["kind"] != "door":
			continue
		var s: String = o["state"]
		if s == "opening":
			o["openness"] = minf(1.0, float(o["openness"]) + float(o["speed"]) * dt)
			if o["openness"] >= 1.0:
				o["state"] = "open"
				o["timer"] = float(o["autoClose"])
				_emit(world, "opened", {"id": o["id"]})
		elif s == "closing":
			o["openness"] = maxf(0.0, float(o["openness"]) - float(o["speed"]) * dt)
			if o["openness"] <= 0.0:
				o["state"] = "closed"
				_emit(world, "closed", {"id": o["id"]})
		elif s == "open" and float(o["autoClose"]) > 0.0:
			o["timer"] = float(o["timer"]) - dt
			if o["timer"] <= 0.0:
				close(world, o["id"])
