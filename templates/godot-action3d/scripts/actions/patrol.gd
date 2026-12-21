extends RefCounted
## ai.patrol: authored waypoint route. Pure/deterministic; yields a desired XZ direction + target in the
## same shape ai3d steering uses ({dir, speed}-style, dir normalized on XZ, zero when idle).
## Events (st.events, rebuilt every step): {type: "arrive"|"depart"|"done", index}.


static func create(points: Array[Vector3], opts: Dictionary = {}) -> Dictionary:
	var waits: Array = []
	var w: Variant = opts.get("wait", 0.0)
	if w is Array:
		waits = (w as Array).duplicate()
	return {
		"points": points.duplicate(), "mode": String(opts.get("mode", "loop")),
		"wait": 0.0 if w is Array else float(w), "waits": waits,
		"arrive_radius": float(opts.get("arrive_radius", 0.3)), "speed": float(opts.get("speed", 1.0)),
		"index": 0, "sign": 1, "timer": 0.0, "waiting": false, "interrupted": false,
		"done": points.is_empty(), "events": [],
	}


static func _wait_at(st: Dictionary, i: int) -> float:
	var waits: Array = st["waits"]
	if i < waits.size():
		return maxf(0.0, float(waits[i]))
	return maxf(0.0, float(st["wait"]))


static func _flat(v: Vector3) -> Vector3:
	return Vector3(v.x, 0.0, v.z)


## Move the index to the next waypoint according to mode; sets done when a "once" route ends.
static func _advance(st: Dictionary) -> void:
	var n: int = (st["points"] as Array).size()
	var i: int = int(st["index"])
	var mode: String = st["mode"]
	if n <= 1:
		st["done"] = true
		return
	if mode == "pingpong":
		var s: int = int(st["sign"])
		if i + s < 0 or i + s >= n:
			s = -s
			st["sign"] = s
		st["index"] = i + s
	elif mode == "once":
		if i >= n - 1:
			st["done"] = true
		else:
			st["index"] = i + 1
	else:
		st["index"] = (i + 1) % n


static func step(st: Dictionary, pos: Vector3, dt: float) -> Dictionary:
	var events: Array = []
	st["events"] = events
	var pts: Array = st["points"]
	var res: Dictionary = {"target": pos, "dir": Vector3.ZERO, "waiting": false, "arrived_index": -1, "speed": 0.0}
	if pts.is_empty():
		return res
	var idx: int = int(st["index"])
	var target: Vector3 = pts[idx]
	res["target"] = target
	if bool(st["done"]) or bool(st["interrupted"]):
		return res
	if bool(st["waiting"]):
		st["timer"] = float(st["timer"]) - dt
		if float(st["timer"]) > 0.0:
			res["waiting"] = true
			return res
		st["waiting"] = false
		_advance(st)
		events.append({"type": "done" if bool(st["done"]) else "depart", "index": idx})
		if bool(st["done"]):
			return res
		idx = int(st["index"])
		target = pts[idx]
		res["target"] = target
	var off: Vector3 = _flat(target - pos)
	if off.length() <= float(st["arrive_radius"]):
		res["arrived_index"] = idx
		events.append({"type": "arrive", "index": idx})
		var wt: float = _wait_at(st, idx)
		var last_once: bool = pts.size() <= 1 or (String(st["mode"]) == "once" and idx >= pts.size() - 1)
		if wt > 0.0 and not last_once:
			st["waiting"] = true
			st["timer"] = wt
			res["waiting"] = true
		else:
			_advance(st)
			events.append({"type": "done" if bool(st["done"]) else "depart", "index": idx})
		return res
	res["dir"] = off.normalized()
	res["speed"] = float(st["speed"])
	return res


## Stop steering (e.g. while chasing). Route state is kept.
static func interrupt(st: Dictionary) -> void:
	st["interrupted"] = true
	st["waiting"] = false


## Continue from the waypoint nearest to pos (XZ).
static func resume(st: Dictionary, pos: Vector3) -> void:
	var pts: Array = st["points"]
	st["interrupted"] = false
	st["waiting"] = false
	if pts.is_empty():
		return
	var best: int = 0
	var bd: float = INF
	for i: int in pts.size():
		var d: float = _flat((pts[i] as Vector3) - pos).length_squared()
		if d < bd:
			bd = d
			best = i
	st["index"] = best
	st["done"] = false


static func is_done(st: Dictionary) -> bool:
	return bool(st["done"])
