extends "res://tests/test_base.gd"
const B := preload("res://scripts/actions/build_core.gd")

const BLOCK: Dictionary = {"id": "block", "hp": 10.0}
const SLAB: Dictionary = {"id": "slab", "footprint": Vector3i(2, 1, 1), "hp": 5.0}


func test_place_and_piece_at() -> void:
	var st: Dictionary = B.create()
	var r: Dictionary = B.place(st, BLOCK, Vector3i(1, 0, 1))
	check(r["ok"] and r["id"] == 1, "placed")
	check(B.piece_at(st, Vector3i(1, 0, 1))["id"] == 1, "piece_at")
	check(B.piece_at(st, Vector3i(0, 0, 0)).is_empty(), "empty cell")
	check(not B.place(st, BLOCK, Vector3i(1, 0, 1))["ok"] and B.place(st, BLOCK, Vector3i(1, 0, 1))["error"] == "occupied", "occupied")


func test_rotation_swaps_footprint() -> void:
	var st: Dictionary = B.create()
	B.place(st, SLAB, Vector3i(0, 0, 0), 1)  # occupies (0,0,0),(0,0,1)
	check(not B.piece_at(st, Vector3i(0, 0, 1)).is_empty(), "rot 1 extends along z")
	check(B.piece_at(st, Vector3i(1, 0, 0)).is_empty(), "not along x")
	check(B.footprint(SLAB, 2) == Vector3i(2, 1, 1), "rot 2 unswapped")


func test_multi_cell_overlap_blocked() -> void:
	var st: Dictionary = B.create()
	B.place(st, SLAB, Vector3i(0, 0, 0))
	check(B.can_place(st, BLOCK, Vector3i(1, 0, 0))["error"] == "occupied", "overlaps slab tail")
	check(B.can_place(st, BLOCK, Vector3i(2, 0, 0))["ok"], "free next to slab")


func test_bounds() -> void:
	var st: Dictionary = B.create({"bounds_min": Vector3i(0, 0, 0), "bounds_max": Vector3i(3, 3, 3)})
	check(B.can_place(st, BLOCK, Vector3i(3, 0, 0))["ok"], "edge ok")
	check(B.can_place(st, BLOCK, Vector3i(4, 0, 0))["error"] == "out of bounds", "outside")
	check(B.can_place(st, SLAB, Vector3i(3, 0, 0))["error"] == "out of bounds", "footprint crosses edge")
	check(B.can_place(B.create(), BLOCK, Vector3i(-99, 0, 99))["ok"], "unbounded by default")


func test_support_required() -> void:
	var st: Dictionary = B.create({"require_support": true})
	check(B.can_place(st, BLOCK, Vector3i(0, 1, 0))["error"] == "unsupported", "floating")
	check(B.place(st, BLOCK, Vector3i(0, 0, 0))["ok"], "ground")
	check(B.place(st, BLOCK, Vector3i(0, 1, 0))["ok"], "stacked")
	check(B.can_place(st, {"id": "anchor", "anchored": true}, Vector3i(5, 4, 5))["ok"], "anchored floats")


func test_world_cell_conversion() -> void:
	var st: Dictionary = B.create({"cell": Vector3(2, 1, 2)})
	check(B.world_to_cell(st, Vector3(3.9, 0.5, -0.1)) == Vector3i(1, 0, -1), "world_to_cell")
	check(B.cell_to_world(st, Vector3i(1, 0, -1)) == Vector3(3, 0.5, -1), "cell_to_world center")


func test_attach_cell_faces() -> void:
	check(B.attach_cell(Vector3i(2, 0, 2), Vector3i(0, 1, 0), BLOCK) == Vector3i(2, 1, 2), "top")
	check(B.attach_cell(Vector3i(2, 0, 2), Vector3i(1, 0, 0), BLOCK) == Vector3i(3, 0, 2), "+x")
	check(B.attach_cell(Vector3i(2, 0, 2), Vector3i(-1, 0, 0), SLAB) == Vector3i(0, 0, 2), "-x uses footprint width")
	check(B.attach_cell(Vector3i(3, 0, 5), Vector3i(0, 1, 0), SLAB, 0, true) == Vector3i(2, 1, 5), "snap to footprint multiple")
	check(B.attach_cell(Vector3i(-1, 0, 0), Vector3i(0, 1, 0), SLAB, 0, true) == Vector3i(-2, 1, 0), "snap negative")


func test_damage_and_break() -> void:
	var st: Dictionary = B.create()
	var id: int = B.place(st, BLOCK, Vector3i.ZERO)["id"]
	var r: Dictionary = B.damage(st, id, 4.0)
	check(not r["broken"] and r["hp"] == 6.0, "damaged")
	r = B.damage(st, id, 6.0)
	check(r["broken"], "broken")
	check(B.piece_at(st, Vector3i.ZERO).is_empty(), "removed on break")
	var types: Array = (st["events"] as Array).map(func(e: Dictionary) -> String: return e["type"])
	check(types == ["placed", "damaged", "damaged", "broken"], "events " + str(types))


func test_unbreakable() -> void:
	var st: Dictionary = B.create()
	var id: int = B.place(st, {"id": "bedrock", "hp": 1.0, "unbreakable": true}, Vector3i.ZERO)["id"]
	check(not B.damage(st, id, 999.0)["broken"] and not B.piece_at(st, Vector3i.ZERO).is_empty(), "survives")


func test_remove_frees_cells() -> void:
	var st: Dictionary = B.create()
	var id: int = B.place(st, SLAB, Vector3i.ZERO)["id"]
	check(B.remove(st, id) and not B.remove(st, id), "remove once")
	check(B.place(st, BLOCK, Vector3i(1, 0, 0))["ok"], "cells freed")


func test_collapse_reports_unsupported() -> void:
	var st: Dictionary = B.create({"require_support": true})
	var base: int = B.place(st, BLOCK, Vector3i(0, 0, 0))["id"]
	var mid: int = B.place(st, BLOCK, Vector3i(0, 1, 0))["id"]
	var top: int = B.place(st, BLOCK, Vector3i(0, 2, 0))["id"]
	var side: int = B.place(st, BLOCK, Vector3i(5, 0, 0))["id"]
	check(B.unsupported(st).is_empty(), "stable")
	var r: Dictionary = B.damage(st, mid, 99.0)
	check(r["broken"] and r["unsupported"] == [top], "top orphaned: " + str(r["unsupported"]))
	check(not B.piece_at(st, Vector3i(0, 2, 0)).is_empty(), "orphan not removed")
	check(base != 0 and side != 0, "ids")
