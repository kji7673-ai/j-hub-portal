import os
import sys
import tempfile
import unittest
from decimal import Decimal
from unittest import mock

PORTAL_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if PORTAL_DIR not in sys.path:
    sys.path.insert(0, PORTAL_DIR)


class TestScaleReviewBoundaryAreaPortal(unittest.TestCase):
    def setUp(self):
        from app import app
        self.app = app
        self.app.config["TESTING"] = True

    def _auth_client(self, user_name="테스트담당자", is_master=False):
        c = self.app.test_client()
        with c.session_transaction() as sess:
            sess["logged_in"] = True
            sess["user_name"] = user_name
            sess["display_name"] = user_name
            sess["is_master"] = is_master
            sess["is_admin"] = is_master
        return c

    def test_01_doc_outline_extractor_no_non_housing_to_donation_leak(self):
        from core.scale_review.doc_outline_extractor import build_document_candidate_bundle
        bundle = build_document_candidate_bundle(
            filename="test.pdf",
            precomputed_extract={
                "text_found": True,
                "total_pages": 5,
                "project_meta": {"zone_name": "테스트구역", "address": "서울 테스트구 1-1"},
                "plan_variants": [{
                    "id": "v1",
                    "label": "계획안",
                    "is_summary": True,
                    "land_use": {
                        "gross_zone_area_sqm": 67152.11,
                        "apartment_site_area_sqm": 51079.11,
                        "non_housing_subtotal_sqm": 546.0,
                        "doc_road_area_sqm": 16073.0,
                    },
                    "outline": {"far_pct": 299.5, "total_units": 980},
                }],
            },
        )
        bc = bundle["boundary_candidates"][0]
        lu = bc["land_use"]
        self.assertEqual(lu.get("non_housing_subtotal_sqm"), 546.0)
        self.assertEqual(lu.get("doc_road_area_sqm"), 16073.0)
        self.assertIsNone(lu.get("donation_area_sqm"))
        self.assertIsNone(lu.get("donation_ratio_pct"))

    def test_02_doc_map_linkage_tier2_no_rectangle_fabrication(self):
        from core.scale_review.doc_map_linkage_engine import resolve_doc_map_linkage
        res = resolve_doc_map_linkage(
            project_meta={"address": "미등재 테스트동 999"},
            primary_variant={"variant_id": "v1"},
            designated_zones=[],
            vworld_search_fn=lambda q: {"success": True, "lat": 37.55, "lng": 126.97, "label": q},
        )
        self.assertEqual(res["status"], "CANDIDATE_UNREGISTERED")
        self.assertEqual(res["match_tier"], "CANDIDATE_UNREGISTERED")
        self.assertFalse(res["overlay_verified"])
        self.assertIsNone(res["boundary_polygon"])
        self.assertEqual(res["boundary_polygons"], [])

    def test_03_boundary_geometry_preserves_register_area_and_road_dedup(self):
        from core.scale_review.boundary_geometry_engine import clip_parcels_against_boundary
        boundary = [
            [127.0000, 37.5000],
            [127.0010, 37.5000],
            [127.0010, 37.5010],
            [127.0000, 37.5010],
            [127.0000, 37.5000],
        ]
        parcels = [
            {
                "pnu": "P1",
                "jibun": "100-1대",
                "jimok": "대",
                "parea": 500.0,
                "area": 500.0,
                "coords": [
                    [127.0002, 37.5002],
                    [127.0004, 37.5002],
                    [127.0004, 37.5004],
                    [127.0002, 37.5004],
                    [127.0002, 37.5002],
                ],
            },
            {
                "pnu": "P2_TOUCH",
                "jibun": "100-2대",
                "jimok": "대",
                "parea": 200.0,
                "area": 200.0,
                "coords": [
                    [127.000999, 37.5002],
                    [127.0012, 37.5002],
                    [127.0012, 37.5004],
                    [127.000999, 37.5004],
                    [127.000999, 37.5002],
                ],
            },
            {
                "pnu": "R1",
                "jibun": "100-3도",
                "jimok": "도",
                "parea": 300.0,
                "area": 300.0,
                "coords": [
                    [127.0005, 37.5005],
                    [127.0007, 37.5005],
                    [127.0007, 37.5007],
                    [127.0005, 37.5007],
                    [127.0005, 37.5005],
                ],
            },
            {
                "pnu": "R1",
                "jibun": "100-3도",
                "jimok": "도",
                "parea": 300.0,
                "area": 300.0,
                "coords": [
                    [127.0005, 37.5005],
                    [127.0007, 37.5005],
                    [127.0007, 37.5007],
                    [127.0005, 37.5007],
                    [127.0005, 37.5005],
                ],
            },
        ]
        res = clip_parcels_against_boundary(boundary, parcels)
        by_pnu = {p["pnu"]: p for p in res["parcels"]}
        self.assertEqual(by_pnu["P1"]["register_area_sqm"], 500.0)
        self.assertGreater(by_pnu["P1"]["included_area_sqm"], 0.0)
        self.assertEqual(by_pnu["P2_TOUCH"]["split_mode"], "TOUCH_ONLY")
        self.assertEqual(res["touch_only_count"], 1)
        self.assertGreater(res["road_included_area_sqm"], 0.0)
        self.assertIn("uncovered_area_sqm", res)
        self.assertIn("overlap_area_sqm", res)
        self.assertEqual(res["total_register_area_sqm"], 800.0)

    def test_04_area_reconciliation_decimal_thresholds(self):
        from core.scale_review.area_reconciliation_engine import reconcile
        comp_ctx = {"same_plan": True, "same_scope": True, "same_item": True}
        r_ok = reconcile(10100, 10000, comp_ctx)
        self.assertEqual(r_ok["status"], "ELIGIBLE")
        self.assertEqual(Decimal("1.00"), Decimal(str(r_ok["diff_rate_pct"])))
        self.assertEqual(reconcile(10101, 10000, comp_ctx)["status"], "UNRESOLVED")
        self.assertEqual(reconcile(10000, 10000, {"boundary_status": "CANDIDATE_UNREGISTERED"})["status"], "CANDIDATE")
        self.assertEqual(reconcile(10000, 10000, {**comp_ctx, "coverage": "INCOMPLETE_COVERAGE"})["status"], "COVERAGE_CONCERN")
        self.assertEqual(reconcile(None, 10000, comp_ctx)["status"], "PENDING")
        self.assertEqual(reconcile(10000, 10000, {"same_plan": True, "same_scope": False, "same_item": True})["status"], "NOT_COMPARABLE")

    def test_05_method_comparison_aging_none_no_74_fallback(self):
        from core.scale_review.method_comparison_engine import evaluate_and_rank_business_methods
        res = evaluate_and_rank_business_methods({"gross_site_area": 12000.0, "aging_ratio_pct": None}, {})
        rows = res.get("all_methods_comparison_table") or res.get("ranked_methods") or []
        self.assertTrue(rows)
        all_notes = []
        for m in rows:
            notes = m.get("eligibility_notes", [])
            joined = " ".join(str(x) for x in notes)
            self.assertNotIn("74.0%", joined)
            all_notes.extend(notes)
        self.assertTrue(any("노후도 미조회" in str(w) for w in all_notes))

    def test_06_outline_engine_held_and_real_no_fake_defaults(self):
        from core.jhub_outline_engine import build_mindmap_integrated_scale_workflow as b
        r_empty = b({})
        self.assertTrue(r_empty["calculation_hold"]["held"])

        r_neg = b({"non_housing_subtotal_sqm": 546, "doc_road_area_sqm": 16073, "gross_site_area": 14146})
        self.assertTrue(r_neg["calculation_hold"]["held"])

        r_valid = b({"gross_site_area": 67152.11})
        self.assertFalse(r_valid["calculation_hold"]["held"])
        s1 = r_valid["step1_land_use_and_context"]
        self.assertIn("필지 수 미조회", str(s1["land_use_status_table"]))
        self.assertIn("[접도 폭원 미조회 · 12m 가정]", s1["surroundings_context_analysis"]["abutting_road_summary"])

    def test_07_confirm_doc_candidate_and_compare_methods_held(self):
        c = self._auth_client()
        r_conf = c.post("/api/scale-review/confirm-doc-candidate", json={
            "action": "use",
            "boundary_status": "CANDIDATE_UNREGISTERED",
            "address": "서울 테스트구 테스트동 10",
            "area_sqm": 12000,
            "land_use": {"non_housing_subtotal_sqm": 546, "doc_road_area_sqm": 1200},
            "fields": {"far_pct": 250, "total_units": 300},
        })
        self.assertEqual(r_conf.status_code, 200)
        d_conf = r_conf.get_json()
        self.assertEqual(d_conf["boundary_status"], "CANDIDATE")
        self.assertIn("용적률", d_conf["dependent_holds"])
        self.assertNotIn("donation_area_sqm", d_conf["applied_params"])

        r_cmp = c.post("/api/scale-review/compare-methods", json={})
        self.assertEqual(r_cmp.status_code, 200)
        d_cmp = r_cmp.get_json()
        self.assertTrue(d_cmp["held"])
        self.assertEqual(d_cmp["rows"], [])

    def test_08_portal_export_excel_409_when_held_or_unresolved(self):
        c = self._auth_client()
        with mock.patch("routes.api_scale_review._scale_scope_all_confirmed", return_value=True), \
             mock.patch("routes.api_scale_review._scale_scope_has_estimates", return_value=False):
            r1 = c.post(
                "/api/scale-review/export-formula-excel",
                headers={"X-JH-Scope": "test-scope"},
                json={"reconciliation_status": "UNRESOLVED", "address": "테스트"},
            )
            self.assertEqual(r1.status_code, 409)
            r2 = c.post(
                "/api/scale-review/export-formula-excel",
                headers={"X-JH-Scope": "test-scope"},
                json={"calculation_hold": {"held": True}, "address": "테스트"},
            )
            self.assertEqual(r2.status_code, 409)

    def test_09_session_progress_401_and_owner_isolation(self):
        with tempfile.NamedTemporaryFile(suffix=".json") as tf:
            with mock.patch("core.scale_review.domain_asset_flywheel.SAVED_SESSIONS_FILE", tf.name), \
                 mock.patch("core.shared_ai_context.sync_step_and_platform_snapshot", return_value=None):
                anon = self.app.test_client()
                r401 = anon.get("/api/scale-review/session-progress")
                self.assertEqual(r401.status_code, 401)

                c_a = self._auth_client(user_name="userA", is_master=False)
                c_a.post("/api/scale-review/session-progress", json={"snapshot_id": "S_A", "address": "A구역"})

                c_b = self._auth_client(user_name="userB", is_master=False)
                c_b.post("/api/scale-review/session-progress", json={"snapshot_id": "S_B", "address": "B구역"})

                res_a = c_a.get("/api/scale-review/session-progress").get_json()
                ids_a = [s["snapshot_id"] for s in res_a["sessions"]]
                self.assertIn("S_A", ids_a)
                self.assertNotIn("S_B", ids_a)

    def test_10_vworld_recursive_2x2_split_and_incomplete_coverage(self):
        c = self._auth_client()
        poly_coords = [
            [127.000, 37.500],
            [127.002, 37.500],
            [127.002, 37.502],
            [127.000, 37.502],
            [127.000, 37.500],
        ]

        def _make_feats(n):
            return [{
                "properties": {"pnu": f"PNU_{i}", "jibun": f"{i}대", "parea": 0},
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [[[127.0005, 37.5005], [127.0006, 37.5005], [127.0006, 37.5006], [127.0005, 37.5006], [127.0005, 37.5005]]],
                },
            } for i in range(n)]

        def _fake_vworld_always_300(url_builder, **kwargs):
            return {"response": {"result": {"featureCollection": {"features": _make_feats(300)}}}}

        with mock.patch("routes.api_scale_review.fetch_vworld_json_with_failover", side_effect=_fake_vworld_always_300):
            resp = c.post("/api/scale-review/vworld-polygon-lookup", json={"polygon": poly_coords})
            self.assertEqual(resp.status_code, 200)
            data = resp.get_json()
            self.assertEqual(data["coverage"], "INCOMPLETE_COVERAGE")
            self.assertGreater(data["diagnostics"]["truncated_tiles"], 0)
            self.assertGreater(data["grid_tiles_queried"], 1)
            self.assertNotEqual(data["parcels"][0]["area"], 250.0)

    def test_11_portal_auth_hardening(self):
        c = self.app.test_client()
        with mock.patch("routes.api_misc.load_security_config", return_value={"strict_auth_mode": True}):
            r_anon = c.get("/scale-review")
            self.assertEqual(r_anon.status_code, 302)
            self.assertIn("/workspace?login=required", r_anon.headers.get("Location", ""))

            c_non_master = self._auth_client(user_name="김중일", is_master=False)
            r_nm = c_non_master.get("/scale-review")
            self.assertEqual(r_nm.status_code, 200)
            self.assertNotIn("심의도서 DB (90건)", r_nm.get_data(as_text=True))


if __name__ == "__main__":
    unittest.main()
