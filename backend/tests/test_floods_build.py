"""The flood bundle builder (brief 5, backend-flood-bundle-api M2; PLAN-5 3.3, 3.7, D25, C2, C6, C16).

End to end offline: the recorded Platte River flood of 2026-11-04 (gauge AGYM7, ``recorded_flood_inputs``) is built
through the real request code with a routing mock transport over the recorded samples (NWS, NWPS, ``riv_gauges``,
NOAA water maps, FEMA, Earthdata GIS catalog, GIBS); the 3DEP elevation and the satellite exports are synthetic (their
answers are rasters of the requested size). No network, no gitignored ``data/``."""

from __future__ import annotations

import json
from pathlib import Path

import httpx
import numpy as np
import pytest
from PIL import Image

import fire3d.http as fhttp
from fire3d import config
from fire3d.contracts import FloodManifest, SatelliteWaterResponse, validate_strict
from fire3d.floods import build, catalog, maps, satellite, store
from fire3d.floods import copy as fcopy
from fire3d.sources import imagery, opera, terrain
from fire3d.sources.terrain import FetchInfo, RasterFetchError

from conftest import recorded_flood_inputs, route_transport

DATA = Path(__file__).parent / "data" / "floods"
NWS, NWPS, MAPS, NFHL, OPERA = (DATA / d for d in ("nws", "nwps", "maps", "nfhl", "opera"))


# ---------------------------------------------------------------------------------------------------------------
# Palette (D25: clouds and no data hatched, never transparent)
# ---------------------------------------------------------------------------------------------------------------
def test_palette_no_view_is_never_transparent():
    cls = np.array([[0, 1, 2, 252, 253, 254, 255, 7]] * 6, np.uint8)
    rgba = satellite.palette_rgba(cls)
    alpha = rgba[..., 3]
    assert (alpha[:, 4] > 0).all() and (alpha[:, 6] > 0).all()                  # 253 cloud, 255 no data
    assert (alpha[:, 7] > 0).all()                                               # an unknown class: no view too
    assert (alpha[:, 0] == 0).all() and (alpha[:, 5] == 0).all()                 # not water, ocean: clear
    assert tuple(rgba[0, 1]) == satellite.RGBA_WATER and tuple(rgba[0, 2]) == satellite.RGBA_PARTIAL
    # clouds and no data are drawn the same way (one diagonal "no view" hatch over the same grey)
    cloud, nodata = ({tuple(int(v) for v in rgba[r, c]) for r in range(6)} for c in (4, 6))
    assert cloud == nodata == {satellite.RGBA_NO_VIEW, satellite.RGBA_NO_VIEW_HATCH}
    out = np.zeros(cls.shape, bool)
    out[:, 6] = True
    assert (satellite.palette_rgba(cls, out)[:, 6, 3] == 0).all()                # outside the image: transparent


def test_stats_and_absolute_caveat_time():
    cls = np.zeros((10, 10), np.uint8)
    cls[0, :] = 253
    cls[1, :] = 255
    cls[2, :5] = 1
    st = satellite.stats_of(cls, (-95.0, 39.0, -94.9, 39.1))
    assert st["cloud_pct"] == pytest.approx(10.0, abs=0.3) and st["nodata_pct"] == pytest.approx(10.0, abs=0.3)
    assert st["water_km2"] > 0 and st["partial_km2"] == 0 and st["area_km2"] > 90
    txt = satellite.date_time_text(1793293589000, "America/Chicago")
    assert txt == "Oct 29, 2026, 12:06 PM CDT"


# ---------------------------------------------------------------------------------------------------------------
# Area
# ---------------------------------------------------------------------------------------------------------------
def test_flood_area_pads_and_cuts_long_floods():
    small = {"bbox_lonlat": [-108.065, 36.787, -108.055, 36.793], "lat": 36.79, "lon": -108.06, "primary_gauge": None}
    a = maps.flood_area(small)
    assert a.extent_m == maps.FLOOD_AOI_MIN_M and a.note is None
    long = {"bbox_lonlat": [-94.84, 39.27, -94.64, 39.77001], "lat": 39.688, "lon": -94.703,
            "primary_gauge": {"lid": "AGYM7", "lon": -94.702611, "lat": 39.688028}}
    a = maps.flood_area(long)
    assert a.extent_m == maps.FLOOD_AOI_MAX_M and "primary river gauge" in a.note
    assert a.center_lon == pytest.approx(-94.702611) and a.center_lat == pytest.approx(39.688028)


# ---------------------------------------------------------------------------------------------------------------
# End-to-end build on the recorded day
# ---------------------------------------------------------------------------------------------------------------
def _tiff_of(req: httpx.Request) -> httpx.Response:
    """A synthetic DSWx export of the requested size and box: no data along the west edge, a band of water, partial
    water around it, a cloud block."""
    import rasterio
    from rasterio.io import MemoryFile
    from rasterio.transform import from_bounds

    w, h = (int(v) for v in req.url.params["size"].split(","))
    box = [float(v) for v in req.url.params["bbox"].split(",")]
    sr = int(req.url.params["bboxSR"])
    a = np.zeros((h, w), np.uint8)
    a[:, : max(1, w // 10)] = 255
    a[h // 2 - h // 20: h // 2 + h // 20, :] = 1
    a[h // 2 + h // 20: h // 2 + h // 12, :] = 2
    a[: h // 5, w // 2: w // 2 + w // 5] = 253
    with MemoryFile() as mem:
        with mem.open(driver="GTiff", width=w, height=h, count=1, dtype="uint8", crs=f"EPSG:{sr}", nodata=255,
                      transform=from_bounds(*box, w, h)) as ds:
            ds.write(a, 1)
        return httpx.Response(200, content=mem.read(), headers={"content-type": "image/tiff"})


def _routes(nfhl_down: bool = False) -> list:
    not_found = httpx.Response(404, json={"title": "Not Found"})
    nwps_files = {"/gauges/AGYM7": NWPS / "nwps_gauge_AGYM7.json", "/gauges/AGYM7/stageflow": NWPS / "nwps_stageflow_AGYM7.json"}

    def nwps(req):
        p = req.url.path.replace("/nwps/v1", "")
        if p in nwps_files:
            return httpx.Response(200, content=nwps_files[p].read_bytes(), headers={"content-type": "application/json"})
        if p.startswith("/reaches/"):
            return httpx.Response(200, content=(NWPS / "nwps_reach_14299883_short_range.json").read_bytes())
        return not_found

    def fema_down(req):
        raise httpx.ConnectError("Connection reset by peer", request=req)

    noaa = "maps.water.noaa.gov"
    return [
        ("api.weather.gov", r"^/alerts/active$", NWS / "nws_flood_active.json"),
        ("api.weather.gov", r"^/(products|zones)/", not_found),
        ("api.water.noaa.gov", r"^/nwps/v1/", nwps),
        ("mapservices.weather.noaa.gov", r"/riv_gauges/MapServer/(0|15)/query$", NWPS / "riv_gauges_bbox.json"),
        (noaa, r"/rfc_max_forecast/MapServer/0/query$", NWPS / "rfc_max_forecast.json"),
        (noaa, r"rfc_based_5day_max_inundation_extent/MapServer/0/query$", MAPS / "rfc_fim_polygons.json"),
        (noaa, r"rfc_based_5day_max_inundation_extent/MapServer/3/query$", MAPS / "rfc_fim_reaches.json"),
        (noaa, r"static_stage_based_catfim/MapServer/\d+/query$", MAPS / "catfim_AGYM7_moderate.json"),
        (noaa, r"ana_inundation_extent/MapServer/0/query$", MAPS / "nwm_analysis.json"),
        (noaa, r"mrf_gfs_5day_max_inundation_extent/MapServer/0/query$", MAPS / "nwm_5day.json"),
        (noaa, r"ana_high_flow_magnitude/MapServer/0/query$", MAPS / "nwm_high_flow.json"),
        ("hazards.fema.gov", r"/28/query$", fema_down if nfhl_down else NFHL / "zones.json"),
        ("hazards.fema.gov", r"/0/query$", fema_down if nfhl_down else NFHL / "availability.json"),
        ("hazards.fema.gov", r"/3/query$", fema_down if nfhl_down else NFHL / "panels.json"),
        ("gis.earthdata.nasa.gov", r"/ImageServer/query$", OPERA / "egis_query.json"),
        ("gis.earthdata.nasa.gov", r"/ImageServer/exportImage$", _tiff_of),
        ("gibs.earthdata.nasa.gov", r"\.xml$", OPERA / "gibs_domain.xml"),
        ("cmr.earthdata.nasa.gov", r"/granules\.json$",
         lambda r: httpx.Response(200, content=(OPERA / ("cmr_s1.json" if "S1" in r.url.params["short_name"]
                                                          else "cmr_hls.json")).read_bytes())),
    ]


@pytest.fixture
def recorded_flood(monkeypatch, flood_iso, no_backoff):
    """The recorded Platte River flood (AGYM7) as the lists know it, every upstream mocked."""
    monkeypatch.setattr(config, "EARTHDATA_TOKEN", None)
    inp, now = recorded_flood_inputs()
    lst = catalog.build_list(inp, now)
    summary = next(s for s in lst["floods"] if (s["primary_gauge"] or {}).get("lid") == "AGYM7")
    monkeypatch.setattr(catalog, "flood_list", lambda refresh=False: lst)
    monkeypatch.setattr(catalog, "resolve", lambda fid: (summary, "live") if fid == summary["id"] else
                        (_ for _ in ()).throw(catalog.FloodNotFound(fid)))

    def dem(grid):
        x = np.linspace(0, 1, grid.width, dtype=np.float32)
        return (250.0 + 40.0 * np.add.outer(x, x)).astype(np.float32), FetchInfo("https://3dep.test", now, False, 0.1), 0

    def no_naip(grid, max_px=2048):
        raise RasterFetchError("NAIP: no imagery over the AOI (0.0% covered)")

    monkeypatch.setattr(terrain, "fetch_dem_info", dem)
    monkeypatch.setattr(imagery, "fetch_naip_info", no_naip)
    calls: list[httpx.Request] = []
    monkeypatch.setattr(fhttp, "_transport", route_transport(_routes(), calls))
    return summary, now, calls


def test_build_recorded_flood_end_to_end(recorded_flood):
    summary, now, calls = recorded_flood
    steps: list[tuple[str, float]] = []
    m = build.build_flood(summary["id"], progress=lambda s, v, msg: steps.append((s, v)), now=now)
    validate_strict(FloodManifest, m)
    bdir = store.flood_dir(summary["id"])
    on_disk = json.loads((bdir / "manifest.json").read_text())
    assert on_disk == json.loads(json.dumps(m)) and m["status"] == "ready" and m["hazard"] == "flood"
    # area: cut to 60 km around the primary gauge; 1024² UTM grid; fire grid = render grid
    assert m["aoi_note"] and m["grid"]["extent_m"] == 60000 and m["grid"]["crs"] == "EPSG:32615"
    assert m["grid"]["render"] == m["grid"]["fire"] and m["grid"]["render"]["width"] == 1024
    # layers
    for name in ("elevation", "sky_view", "water_forecast", "floodplain", "water_satellite", "water_model"):
        info = m["layers"][name]
        assert (bdir / info["file"]).stat().st_size == 1024 * 1024 * (4 if name == "elevation" else 1), name
    assert "naip" not in m["layers"] and m["layer_status"]["naip"]["status"] == "unavailable"
    assert m["layer_status"]["naip"]["reason"] == fcopy.NAIP_DOWN
    assert {k for k, v in m["layer_status"].items() if v["status"] == "ok"} >= {
        "terrain", "water_forecast", "floodplain", "water_satellite", "water_model", "warnings", "gauges"}
    fc = np.fromfile(bdir / m["layers"]["water_forecast"]["file"], np.uint8)
    assert set(np.unique(fc)) <= {0, 255} and (fc == 255).any()
    fp = np.fromfile(bdir / m["layers"]["floodplain"]["file"], np.uint8)
    assert set(np.unique(fp)) <= {0, 1, 2, 3} and (fp == 2).any()
    sat = np.fromfile(bdir / m["layers"]["water_satellite"]["file"], np.uint8).reshape(1024, 1024)
    assert set(np.unique(sat)) <= set(opera.CLASSES) and (sat == 1).any()
    # the chosen pass's tile (T15TUE) ends at 39.638 N: the south of the area is outside the image -> 255 there
    assert (sat[-40:, :] == 255).all()
    # files
    for rel in ("warnings.json", "gauges.json", "satellite.json", "satellite.png", "maps/rfc_fim.geojson",
                "maps/nfhl.geojson", "model/nwm_analysis.geojson"):
        assert (bdir / rel).is_file(), rel
    assert m["files"]["maps"]["rfc_fim"] == "maps/rfc_fim.geojson" and "catfim_AGYM7_moderate" in m["files"]["maps"]
    assert any(k.startswith("nwm_series_") for k in m["files"]["model"])
    gz = json.loads((bdir / "gauges.json").read_text())
    agym7 = next(g for g in gz["gauges"] if g["lid"] == "AGYM7")
    assert agym7["member"] and agym7["series"]["observed"] and agym7["time_zone"] == "America/Chicago"
    al = json.loads((bdir / "warnings.json").read_text())
    assert al["status"] == "available" and {a["vtec"]["office"] for a in al["alerts"]} == {"KEAX"}
    # satellite: measured, locked pass, absolute times only (C16), PNG with lon/lat bounds
    s = json.loads((bdir / "satellite.json").read_text())
    validate_strict(SatelliteWaterResponse, s)
    assert s["measured"] and s["login"] == "not_configured" and s["login_note"] == fcopy.SAT_NOT_SET_UP
    assert s["granules"][0]["route"] == "earthdata_gis" and s["granules"][0]["acquired_ms"] < now
    assert " ago" not in (bdir / "satellite.json").read_text() and "d ago" not in json.dumps(m)
    assert s["image"]["url"].startswith(f"/api/floods/{summary['id']}/satellite.png?granule=DSWx-HLS_")
    img = Image.open(bdir / "satellite.png")
    assert img.mode == "RGBA"
    b = s["image"]["bounds_lonlat"]
    assert b[1] >= 39.63 and b[3] <= m["grid"]["bbox_lonlat"][3] + 1e-4           # cropped to the image's tile
    exports = [c for c in calls if c.url.path.endswith("/exportImage")]
    assert exports and all('"esriMosaicLockRaster"' in c.url.params["mosaicRule"] for c in exports)
    # progress is monotone and finishes; size well under 20 MB; nothing left in staging
    vals = [v for _, v in steps]
    assert vals == sorted(vals) and vals[-1] == 1.0
    assert sum(p.stat().st_size for p in bdir.rglob("*") if p.is_file()) < 20e6
    assert not (bdir / build.STAGING).exists()
    assert store.bundle_state(summary["id"]) == ("ready", now)


def test_fema_down_bundle_still_ready(recorded_flood, monkeypatch):
    summary, now, _ = recorded_flood
    monkeypatch.setattr(fhttp, "_transport", route_transport(_routes(nfhl_down=True)))
    m = build.build_flood(summary["id"], now=now)
    assert m["status"] == "ready" and m["layer_status"]["floodplain"] == {
        "status": "unavailable", "reason": fcopy.NFHL_DOWN, "source": fcopy.CREDIT_NFHL, "time_ms": None}
    assert "floodplain" not in m["layers"] and fcopy.NFHL_DOWN in m["warnings"]


def test_terrain_failure_keeps_the_old_bundle(recorded_flood, monkeypatch):
    summary, now, _ = recorded_flood
    build.build_flood(summary["id"], now=now)
    bdir = store.flood_dir(summary["id"])
    before = (bdir / "manifest.json").read_bytes()

    def down(grid):
        raise RasterFetchError("3DEP: HTTP 503")

    monkeypatch.setattr(terrain, "fetch_dem_info", down)
    with pytest.raises(RuntimeError, match="Terrain"):
        build.build_flood(summary["id"], now=now + 60_000, force=True)
    assert (bdir / "manifest.json").read_bytes() == before and not (bdir / build.STAGING).exists()


def test_rebuild_drops_files_the_new_build_did_not_write(recorded_flood):
    summary, now, _ = recorded_flood
    build.build_flood(summary["id"], now=now)
    bdir = store.flood_dir(summary["id"])
    (bdir / "maps" / "old_layer.geojson").write_text("{}")
    build.build_flood(summary["id"], now=now + 60_000, force=True)
    assert not (bdir / "maps" / "old_layer.geojson").exists() and (bdir / "maps" / "rfc_fim.geojson").is_file()


def test_gate(monkeypatch, flood_iso):
    with pytest.raises(build.BuildRefused) as ei:
        build.gate("fixture-flood")
    assert ei.value.status == 409

    def lists_down(fid):
        raise catalog.ListsUnavailable()

    monkeypatch.setattr(catalog, "resolve", lists_down)
    with pytest.raises(build.BuildRefused) as ei:
        build.gate("flood-20261104-x-flood-abcdef")
    assert ei.value.status == 503

    def not_listed(fid):
        raise catalog.FloodNotFound(fid)

    monkeypatch.setattr(catalog, "resolve", not_listed)
    with pytest.raises(build.BuildRefused) as ei:
        build.gate("flood-20261104-x-flood-abcdef")
    assert ei.value.status == 404
    monkeypatch.setattr(catalog, "resolve", lambda fid: ({"id": fid, "state": "PR", "synthetic": False}, "live"))
    with pytest.raises(build.BuildRefused) as ei:
        build.gate("flood-20261104-x-flood-abcdef")
    assert ei.value.status == 409 and ei.value.detail == fcopy.BUILD_OUTSIDE_L48


# ---------------------------------------------------------------------------------------------------------------
# Credits (review R1) and a failed gauge step (review R2)
# ---------------------------------------------------------------------------------------------------------------
def test_every_source_used_is_credited(recorded_flood):
    """Every layer_status entry that is ``ok`` has a data_sources entry with the same credit line, and every file the
    build wrote from a source is credited: NWS (warnings.json), NWPS with the gauges' data attribution and the RFC
    forecast's issuer (gauges.json), NASA OPERA with its route before the Copernicus clause (satellite.json), the
    National Water Model (analysis and series) and CatFIM. Times in the details are absolute."""
    summary, now, _ = recorded_flood
    m = build.build_flood(summary["id"], now=now)
    names = [d["name"] for d in m["data_sources"]]
    for key, st in m["layer_status"].items():
        if st["status"] == "ok":
            assert st["source"] in names, key
    assert fcopy.CREDIT_NWS in names and fcopy.CREDIT_NWPS in names and fcopy.CREDIT_3DEP in names
    assert fcopy.USGS_OBSERVATIONS in names                                   # AGYM7's NWPS data attribution
    assert any(n.startswith("NWS ") and "issued by NWS" in n for n in names)   # the RFC forecast's issuer
    sat = fcopy.opera_credit("DSWx-HLS", "earthdata_gis")
    assert sat == ("Water seen by satellite: NASA JPL OPERA DSWx-HLS (PO.DAAC, doi:10.5067/OPDSW-PL3V1) via NASA "
                   "Earthdata GIS; contains modified Copernicus Sentinel data") and sat in names
    assert m["layer_status"]["water_satellite"]["source"] == sat
    by_detail = {d["detail"]: d["name"] for d in m["data_sources"]}
    assert any("catfim" in d.lower() and n == fcopy.CREDIT_NWC_EXPERIMENTAL for d, n in by_detail.items())
    assert sum(n == fcopy.CREDIT_NWM for n in names) == 2                     # the analysis map and the series
    assert any("warnings.json" in d and n == fcopy.CREDIT_NWS for d, n in by_detail.items())
    assert all(isinstance(d["fetched_ms"], int) and d["fetched_ms"] > 0 for d in m["data_sources"])
    assert " ago" not in json.dumps(m["data_sources"])
    assert fcopy.CREDIT_NAIP not in names                                     # NAIP failed here: not credited


def test_gauge_step_failure_is_an_outage_not_no_gauge(recorded_flood, monkeypatch):
    """Review R2: when the gauge step raises, gauges.json says the gauges could not be loaded (never "available"
    with no gauge, which the views read as "No river gauge in this flood"), layer_status says so with
    GAUGES_UNAVAILABLE, and the manifest warns."""
    from fire3d.contracts import RiverGaugesResponse
    from fire3d.floods import gauges as gauges_mod

    summary, now, _ = recorded_flood

    def boom(*a, **k):
        raise RuntimeError("unexpected parse error")

    monkeypatch.setattr(gauges_mod, "flood_gauges", boom)
    m = build.build_flood(summary["id"], now=now)
    gz = json.loads((store.flood_dir(summary["id"]) / "gauges.json").read_text())
    validate_strict(RiverGaugesResponse, gz)
    assert gz["status"] == "unavailable" and gz["reason"] == fcopy.GAUGES_UNAVAILABLE
    assert gz["reason_code"] == "upstream_error" and gz["gauges"] == [] and fcopy.GAUGE_NOT_ALL_CLEAR in gz["caveats"]
    assert m["layer_status"]["gauges"] == {"status": "unavailable", "reason": fcopy.GAUGES_UNAVAILABLE,
                                           "source": fcopy.CREDIT_NWPS, "time_ms": None}
    assert fcopy.GAUGES_UNAVAILABLE in m["warnings"] and m["status"] == "ready"
    assert fcopy.CREDIT_NWPS not in [d["name"] for d in m["data_sources"]]


# ---------------------------------------------------------------------------------------------------------------
# Brief 7 (PLAN-7 3.5): a built flood's NWS gauge forecasts and National Water Model series go into the ledger
# ---------------------------------------------------------------------------------------------------------------
def test_a_build_records_gauge_forecasts_and_nwm_series(recorded_flood):
    from fire3d.contracts import LedgerRecord, contract_problems
    from fire3d.ledger import compact, store as ledger_store

    summary, now, _ = recorded_flood
    build.build_flood(summary["id"], now=now)
    bdir = store.flood_dir(summary["id"])
    gz = json.loads((bdir / "gauges.json").read_text())
    recs, total, _ = ledger_store.list_records({"where": summary["id"]}, limit=200)
    assert total == len(recs) > 0 and all(contract_problems(LedgerRecord, r) == [] for r in recs)
    official = [r for r in recs if r["product"] == "gauge_forecast"]
    members = [g for g in gz["gauges"] if g["member"] and ((g.get("series") or {}).get("forecast_issued_ms")
                                                            or (g.get("forecast") or {}).get("issued_ms"))]
    assert len(official) == len(members) > 0
    for r in official:
        g = next(x for x in members if r["id"].startswith(f"flood/{summary['id']}/{x['lid']}/"))
        assert r["kind"] == "official" and r["hazard"] == "flood" and r["mode"] == "live" and r["providers"] == ["nws"]
        assert r["models"] == [] and r["model_status"] is None and r["link"] == g["url"]
        assert r["issuer"].startswith("NWS ") and "River Forecast Center" in r["issuer"]
        payload = json.loads(ledger_store.read_payload(r["id"], "gauge.json"))
        rows = (g.get("series") or {}).get("forecast") or []
        assert payload["forecast_rows"] == [list(x) for x in rows] and payload["forecast"] == g["forecast"]
        assert payload["issuer"] == r["issuer"] and payload["link"] == g["url"]
    nwm = [r for r in recs if r["product"] == "nwm_series"]
    files = [k for k in m_files(bdir) if k.startswith("nwm_series_")]
    assert files and nwm and all(r["kind"] == "model" and r["providers"] == ["noaa-nwm"] for r in nwm)
    for r in nwm:
        s = json.loads(ledger_store.read_payload(r["id"], "series.json"))
        assert len(s["series"]) == 1 and r["id"].endswith(f"/{s['series'][0]['name']}/{s['series'][0]['reference_ms']}")
        assert compact.sha256(ledger_store.read_payload(r["id"], "series.json")) == r["files"][0]["sha256"]
    # a rebuild with the same answers records nothing new (one record per issue and reference time)
    build.build_flood(summary["id"], now=now, force=True)
    assert ledger_store.list_records({"where": summary["id"]}, limit=200)[1] == total


def m_files(bdir) -> dict:
    return (json.loads((bdir / "manifest.json").read_text())["files"] or {}).get("model") or {}


def test_a_ledger_failure_never_fails_a_flood_build(recorded_flood, monkeypatch):
    from fire3d.ledger import store as ledger_store

    summary, now, _ = recorded_flood

    def boom(*a, **k):
        raise OSError("disk full")

    monkeypatch.setattr(ledger_store, "write_record", boom)
    m = build.build_flood(summary["id"], now=now)
    assert m["status"] == "ready" and ledger_store.list_records()[1] == 0
