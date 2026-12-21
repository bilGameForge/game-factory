extends RefCounted
## building.place / building.break on a generic integer grid (no game-specific piece knowledge).
## def: {id, footprint: Vector3i, hp, unbreakable, anchored}. Events: placed / damaged / broken.
## Support model (require_support): a piece is supported if it sits on y=0, is anchored, or a supported
## piece is directly beneath any of its bottom cells.


static func create(opts: Dictionary = {}) -> Dictionary:
	var bmin: Variant = opts.get("bounds_min", null)
	var bmax: Variant = opts.get("bounds_max", null)
	return {
		"cell": opts.get("cell", Vector3.ONE), "bmin": bmin, "bmax": bmax,
		"bounded": bmin != null and bmax != null, "require_support": bool(opts.get("require_support", false)),
		"pieces": {}, "occ": {}, "next_id": 1, "events": [],
	}


static func footprint(def: Dictionary, rot: int = 0) -> Vector3i:
	var f: Vector3i = def.get("footprint", Vector3i.ONE)
	return Vector3i(f.z, f.y, f.x) if posmod(rot, 2) == 1 else f


static func cells_of(origin: Vector3i, fp: Vector3i) -> Array[Vector3i]:
	var out: Array[Vector3i] = []
	for y: int in fp.y:
		for z: int in fp.z:
			for x: int in fp.x:
				out.append(origin + Vector3i(x, y, z))
	return out


static func world_to_cell(st: Dictionary, p: Vector3) -> Vector3i:
	var s: Vector3 = st["cell"]
	return Vector3i(floori(p.x / s.x), floori(p.y / s.y), floori(p.z / s.z))


## Center of the cell in world space.
static func cell_to_world(st: Dictionary, c: Vector3i) -> Vector3:
	var s: Vector3 = st["cell"]
	return (Vector3(c) + Vector3(0.5, 0.5, 0.5)) * s


static func piece_at(st: Dictionary, cell: Vector3i) -> Dictionary:
	var id: int = int((st["occ"] as Dictionary).get(cell, 0))
	return (st["pieces"] as Dictionary).get(id, {})


static func _supported_cells(st: Dictionary, def: Dictionary, cells: Array[Vector3i]) -> bool:
	if bool(def.get("anchored", false)):
		return true
	var occ: Dictionary = st["occ"]
	for c: Vector3i in cells:
		if c.y == 0 or occ.has(c + Vector3i.DOWN):
			return true
	return false


static func can_place(st: Dictionary, def: Dictionary, cell: Vector3i, rot: int = 0) -> Dictionary:
	var cells: Array[Vector3i] = cells_of(cell, footprint(def, rot))
	var occ: Dictionary = st["occ"]
	if bool(st["bounded"]):
		var lo: Vector3i = st["bmin"]
		var hi: Vector3i = st["bmax"]
		for c: Vector3i in cells:
			if c.x < lo.x or c.y < lo.y or c.z < lo.z or c.x > hi.x or c.y > hi.y or c.z > hi.z:
				return {"ok": false, "error": "out of bounds"}
	for c: Vector3i in cells:
		if occ.has(c):
			return {"ok": false, "error": "occupied"}
	if bool(st["require_support"]):
		var own: Dictionary = {}
		for c: Vector3i in cells:
			own[c] = true
		var below_ok: bool = bool(def.get("anchored", false))
		for c: Vector3i in cells:
			if c.y == 0 or (occ.has(c + Vector3i.DOWN) and not own.has(c + Vector3i.DOWN)):
				below_ok = true
		if not below_ok:
			return {"ok": false, "error": "unsupported"}
	return {"ok": true, "error": ""}


static func place(st: Dictionary, def: Dictionary, cell: Vector3i, rot: int = 0) -> Dictionary:
	var chk: Dictionary = can_place(st, def, cell, rot)
	if not bool(chk["ok"]):
		return {"ok": false, "id": -1, "error": chk["error"]}
	var id: int = int(st["next_id"])
	st["next_id"] = id + 1
	var fp: Vector3i = footprint(def, rot)
	var hp: float = float(def.get("hp", 1.0))
	(st["pieces"] as Dictionary)[id] = {
		"id": id, "def": String(def.get("id", "")), "origin": cell, "rot": posmod(rot, 4), "footprint": fp,
		"hp": hp, "max_hp": hp, "unbreakable": bool(def.get("unbreakable", false)), "anchored": bool(def.get("anchored", false)),
	}
	for c: Vector3i in cells_of(cell, fp):
		(st["occ"] as Dictionary)[c] = id
	(st["events"] as Array).append({"type": "placed", "id": id, "cell": cell})
	return {"ok": true, "id": id, "error": ""}


## Origin cell for placing `def` against face `normal` (unit axis) of `hit_cell`. snap aligns the
## tangential axes to multiples of the footprint (Minecraft-style tiling).
static func attach_cell(hit_cell: Vector3i, normal: Vector3i, def: Dictionary, rot: int = 0, snap: bool = false) -> Vector3i:
	var fp: Vector3i = footprint(def, rot)
	var o: Array[int] = [hit_cell.x, hit_cell.y, hit_cell.z]
	var n: Array[int] = [normal.x, normal.y, normal.z]
	var f: Array[int] = [fp.x, fp.y, fp.z]
	for a: int in 3:
		if n[a] > 0:
			o[a] += 1
		elif n[a] < 0:
			o[a] -= f[a]
		elif snap and f[a] > 1:
			o[a] -= posmod(o[a], f[a])
	return Vector3i(o[0], o[1], o[2])


static func remove(st: Dictionary, id: int) -> bool:
	var pieces: Dictionary = st["pieces"]
	if not pieces.has(id):
		return false
	var p: Dictionary = pieces[id]
	for c: Vector3i in cells_of(p["origin"], p["footprint"]):
		(st["occ"] as Dictionary).erase(c)
	pieces.erase(id)
	return true


## Ids of pieces with no support path to the ground/anchors (caller decides what to do with them).
static func unsupported(st: Dictionary) -> Array:
	var pieces: Dictionary = st["pieces"]
	var occ: Dictionary = st["occ"]
	var ok: Dictionary = {}
	var queue: Array = []
	for id: int in pieces:
		var p: Dictionary = pieces[id]
		if bool(p["anchored"]) or (p["origin"] as Vector3i).y == 0:
			ok[id] = true
			queue.append(id)
	while not queue.is_empty():
		var p2: Dictionary = pieces[queue.pop_back()]
		for c: Vector3i in cells_of(p2["origin"], p2["footprint"]):
			var up: Vector3i = c + Vector3i.UP
			if not occ.has(up):
				continue
			var qid: int = occ[up]
			var q: Dictionary = pieces[qid]
			if not ok.has(qid) and (q["origin"] as Vector3i).y == up.y:
				ok[qid] = true
				queue.append(qid)
	var out: Array = []
	for id: int in pieces:
		if not ok.has(id):
			out.append(id)
	out.sort()
	return out


static func damage(st: Dictionary, id: int, amount: float) -> Dictionary:
	var pieces: Dictionary = st["pieces"]
	if not pieces.has(id):
		return {"broken": false, "hp": 0.0, "unsupported": []}
	var p: Dictionary = pieces[id]
	if bool(p["unbreakable"]):
		return {"broken": false, "hp": p["hp"], "unsupported": []}
	p["hp"] = maxf(0.0, float(p["hp"]) - amount)
	var events: Array = st["events"]
	events.append({"type": "damaged", "id": id, "hp": p["hp"]})
	if float(p["hp"]) > 0.0:
		return {"broken": false, "hp": p["hp"], "unsupported": []}
	remove(st, id)
	events.append({"type": "broken", "id": id, "cell": p["origin"]})
	return {"broken": true, "hp": 0.0, "unsupported": unsupported(st) if bool(st["require_support"]) else []}
