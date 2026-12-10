"""Pydantic v2 mirrors of the JSON contracts (SPEC 5.1 bundle files and SPEC 6 HTTP API).

Field names, Literal values and optionality match the TypeScript shapes exactly
(``web/src/api/types.ts`` mirrors the same shapes):

  * ``x: T | null`` in TS  -> required field typed ``T | None`` (always serialized, possibly as ``null``).
  * ``x?: T`` in TS        -> ``T | None = None`` that is **omitted** from dumps when ``None``.

Models allow unknown fields (lossless round trips); :func:`contract_problems` / :func:`validate_strict` flag them
plus any type error, so producers can check their output exactly. Dump with :func:`dump` (JSON-safe dict).
"""

from __future__ import annotations

from typing import Any, Iterator, Literal, TypeVar

import orjson
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

# ----------------------------------------------------------------------------------------------------------------
# Literal types
# ----------------------------------------------------------------------------------------------------------------
Mode = Literal["live", "historical"]
BundleStatus = Literal["none", "building", "ready", "error"]
ManifestStatus = Literal["building", "ready", "error"]
RunStatus = Literal["running", "ready", "error"]
# Brief 7: the ensemble ids are the allowed ensemble rows of backend/fire3d/weather/registry.py plus "perturbed" and
# "none" (test_weather_registry.py checks both sides); pydantic needs a Literal, so the ids are spelled here.
EnsembleKind = Literal["gfs025", "ecmwf_ifs025", "ecmwf_aifs025", "perturbed", "none"]
EnsembleRequest = Literal["auto", "gfs025", "ecmwf_ifs025", "ecmwf_aifs025", "perturbed", "none"]
WeatherModelFamily = Literal["physics", "ai"]                  # brief 7 (PLAN-7 4.1)
WeatherModelRole = Literal["anchor", "fill", "ensemble"]
ModelStatus = Literal["shadow", "shown", "default"]            # ordered shadow < shown < default
LayerGrid = Literal["render", "fire", "image", "points"]
LayerDtype = Literal["float32", "uint8", "uint16", "int16", "jpeg"]
Instrument = Literal["VIIRS", "MODIS", "GOES", "LANDSAT"]
DayNight = Literal["D", "N"]
EventType = Literal[
    "ignition", "rapid_growth", "spot_fire", "ridge_crossing", "containment", "peak_wind", "wind_shift", "perimeter_update"
]
EventConfidence = Literal["observed", "estimated", "probable"]
JobKind = Literal["build", "forecast", "refresh"]
JobState = Literal["queued", "running", "done", "error"]
AircraftCategory = Literal["airtanker", "helicopter", "air_attack", "lead_plane", "other_fire", "unknown"]

SCHEMA_VERSION = 1


def _is_none(v: Any) -> bool:
    return v is None


def Optional_(**kw: Any) -> Any:
    """A TS ``x?: T`` field: defaults to None and is left out of dumps when None."""
    return Field(default=None, exclude_if=_is_none, **kw)


class ContractModel(BaseModel):
    """Base for all contract models: unknown keys are kept (and reported by :func:`contract_problems`)."""

    model_config = ConfigDict(extra="allow", populate_by_name=True)


# ----------------------------------------------------------------------------------------------------------------
# SPEC 5.1 - bundle
# ----------------------------------------------------------------------------------------------------------------
# Brief 3 (CONTRACT 14.1): whose record a list row is, and the ten accuracy regions (14.4).
RecordSource = Literal["calfire", "wfigs"]
ContainedKind = Literal["contained", "controlled", "out"]
AccuracyRegionId = Literal["NWCC", "NRCC", "GBCC", "SWCC", "SACC-SP", "SACC-SE", "RMCC", "EACC", "ONCC", "OSCC"]


class OtherRecord(ContractModel):
    """Another agency's record of the same fire (California rows matched to WFIGS records; CONTRACT 14.1)."""

    source: RecordSource
    id: str                             # CAL FIRE UniqueId or IRWIN id
    name: str                           # that record's name, verbatim (a complex member's own name)
    issuer: str                         # same rule as record_issuer
    agency: str | None                  # plain protecting-agency name, null if unknown
    agency_code: str | None             # verbatim code ("USFS"), null for CAL FIRE
    acres: float | None
    percent_contained: float | None
    is_active: bool                     # that agency's own active status
    updated_ms: int | None              # that record's own update time
    url: str | None                     # that record's human-readable page (https)


def _fill_summary_defaults(s: IncidentSummary) -> None:
    """CONTRACT 14.1 defaults for old manifests and fixtures (CAL FIRE rows without the brief-3 fields): ``uid <-
    calfire_uid``, ``record_source "calfire"``, ``record_issuer "CAL FIRE"``, ``agency "CAL FIRE"``, ``source_name <-
    name``, ``active_sources ["calfire"] if is_active else []``, and ``state`` / ``time_zone`` from the location
    (``regions.state_at`` / ``regions.time_zone_at``; fallback the state's main zone, then "UTC"; never
    America/Los_Angeles by default). Only fields the input did not give are filled (``model_fields_set``). A NIFC
    WFIGS summary without an issuer gets the 14.2 issuer text from its ``agency_code`` ("USFS via NIFC WFIGS", else
    "NIFC WFIGS (IRWIN)"), never "CAL FIRE".

    Runs after validation (not as a before-validator), so strict JSON checks keep their JSON semantics."""
    given = s.model_fields_set
    put = lambda k, v: object.__setattr__(s, k, v)  # no validate_assignment on contract models
    if "record_source" not in given or s.record_source is None:
        put("record_source", "calfire")
    cal = s.record_source == "calfire"
    if "uid" not in given:
        put("uid", s.calfire_uid)
    if "record_issuer" not in given or s.record_issuer is None:
        # CONTRACT 14.2 issuer rule (catalog.record_issuer): never CAL FIRE for a NIFC WFIGS record
        code = (s.agency_code or "").strip()
        put("record_issuer", "CAL FIRE" if cal else (f"{code} via NIFC WFIGS" if code else "NIFC WFIGS (IRWIN)"))
    if "agency" not in given and cal:
        put("agency", "CAL FIRE")
    if "source_name" not in given:
        put("source_name", s.name)
    if "active_sources" not in given and cal:
        put("active_sources", ["calfire"] if s.is_active else [])
    if "contained_kind" not in given and cal and s.contained_ms is not None:
        put("contained_kind", "contained")    # CAL FIRE's own containment date (ExtinguishedDate)
    if "state" not in given or "time_zone" not in given:
        _fill_place(s, given, put)


def _fill_place(s: IncidentSummary, given: set[str], put: Any) -> None:
    """``state`` / ``time_zone`` of a summary from its location (``fire3d.regions``, offline). Without the regions
    module (before us-catalog M2) both stay unset, so readers show the viewer's zone, labelled (never Pacific)."""
    try:
        from . import regions
    except ImportError:
        return
    lon, lat = float(s.lon), float(s.lat)
    if "state" not in given:
        put("state", regions.state_at(lon, lat))
    if "time_zone" not in given:
        tz = regions.time_zone_at(lon, lat)
        if tz is None and s.state:
            tz = regions.main_zone(s.state)
        put("time_zone", tz or "UTC")


class IncidentSummary(ContractModel):
    id: str
    name: str
    mode: Mode
    year: int
    calfire_uid: str                    # DEPRECATED (brief 3): the CAL FIRE UniqueId, or "" when not CAL FIRE's record
    started_ms: int
    updated_ms: int | None
    contained_ms: int | None
    acres: float | None
    percent_contained: float | None
    is_active: bool
    county: str | None
    location: str | None
    admin_unit: str | None
    url: str | None
    lat: float
    lon: float
    detections_24h: int | None          # live only
    bundle_status: BundleStatus
    bundle_built_ms: int | None
    # Brief 3 additions (CONTRACT 14.1). The five (R) fields are required in web/src/api/types.ts since the
    # integration; here they keep a default because old manifests and fixtures lack them, and the after-validator
    # (_fill_summary_defaults) fills them on read, so every dump and every response carries them (never omitted).
    uid: str | None = None                              # (R) CAL FIRE UniqueId, or IRWIN id (upper case, no braces)
    record_source: RecordSource | None = None           # (R) whose record this row is; absent on read = "calfire"
    record_issuer: str | None = None                    # (R) "CAL FIRE" | "USFS via NIFC WFIGS" | "NIFC WFIGS (IRWIN)"
    state: str | None = None                            # (R) USPS code of the point of origin (48 + "DC"); null off-US
    time_zone: str | None = None                        # (R) IANA zone of the reported location, never assumed
    agency: str | None = None                           # protecting agency, plain name; "CAL FIRE" for CAL FIRE rows
    agency_code: str | None = None                      # protecting-agency code, verbatim ("USFS", "C&L")
    irwin_id: str | None = None                         # WFIGS rows; CAL FIRE rows matched to ONE WFIGS fire
    unique_fire_id: str | None = None                   # NWCG UniqueFireIdentifier, e.g. "2026-TXTXS-000006"
    source_name: str | None = Optional_()               # the record's name verbatim
    gacc: str | None = None                             # WFIGS GACC code verbatim
    accuracy_region: AccuracyRegionId | None = None     # null: "Accuracy not yet tested here" (14.4)
    active_sources: list[RecordSource] = Field(default_factory=list)   # which records call the fire active
    other_records: list[OtherRecord] = Field(default_factory=list)     # California rows matched to WFIGS records
    complex_name: str | None = None                     # a member fire outside California: "Part of the X Complex"
    complex_members: list[str] = Field(default_factory=list)          # a CAL FIRE complex row: WFIGS member names
    aliases: list[str] = Field(default_factory=list)    # other ids that resolve to this row (14.2 "Id pinning")
    # Which agency time `contained_ms` is (14.17): WFIGS rows take ContainmentDateTime ("contained"), else
    # ControlDateTime ("controlled"), else FireOutDateTime ("out"); CAL FIRE rows "contained". Null with no time, or on
    # an older WFIGS manifest (the web then shows no containment date rather than a wrongly labelled one).
    contained_kind: ContainedKind | None = None

    @model_validator(mode="after")
    def _brief3_defaults(self) -> IncidentSummary:
        _fill_summary_defaults(self)
        return self


class LayerInfo(ContractModel):
    file: str                           # path relative to the bundle dir
    grid: LayerGrid
    dtype: LayerDtype
    width: int | None = Optional_()
    height: int | None = Optional_()
    count: int | None = Optional_()     # points layers
    units: str | None = Optional_()
    nodata: float | None = Optional_()
    min: float | None = Optional_()
    max: float | None = Optional_()
    description: str


class ForecastSummary(ContractModel):
    run_id: str
    status: RunStatus
    issued_ms: int
    start_ms: int
    horizon_h: int
    ensemble: EnsembleKind
    members: int
    file: str                           # "forecasts/{run_id}/forecast.json"
    anchor: str | None = Optional_()    # brief 7 (critique F3): as ForecastWeather.anchor; set when the run is ready


class TimeRange(ContractModel):
    start_ms: int
    end_ms: int
    # live: latest observation of the fire = the newest of its detections / mapped perimeters and the confirmed
    # satellite passes over it that saw no new fire (SPEC 8.3); historical: end_ms
    now_ms: int
    last_detection_ms: int | None = Optional_()   # live: newest detection or mapped perimeter (burned area known to here)
    last_pass_ms: int | None = Optional_()        # live: newest confirmed VIIRS/MODIS pass over the fire (any outcome)


class GridSize(ContractModel):
    width: int
    height: int
    res_m: float


class ManifestGrid(ContractModel):
    crs: str
    utm_zone: int
    center_e: float
    center_n: float
    extent_m: float
    bbox_lonlat: tuple[float, float, float, float]   # w, s, e, n
    render: GridSize
    fire: GridSize
    elev_min_m: float
    elev_max_m: float


class Ignition(ContractModel):
    x: float
    z: float
    lat: float
    lon: float
    t_ms: int
    source: str


class DataSource(ContractModel):
    name: str
    detail: str
    fetched_ms: int


class ManifestStats(ContractModel):
    final_acres_observed: float
    detections: int
    perimeters: int


class IncidentManifest(ContractModel):
    schema_version: Literal[1]
    id: str
    name: str
    mode: Mode
    status: ManifestStatus
    summary: IncidentSummary
    time_origin_ms: int
    time_range: TimeRange
    grid: ManifestGrid
    layers: dict[str, LayerInfo]        # elevation fuel canopy_cover canopy_height burn_severity? observed_arrival naip sky_view water? trees
    ignition: Ignition | None
    default_profile_path: list[tuple[float, float]]   # local [x, z] polyline
    fuels_edition: str
    data_sources: list[DataSource]
    stats: ManifestStats
    forecasts: list[ForecastSummary]    # newest first
    warnings: list[str]
    built_ms: int                       # also the cache-buster (?v=built_ms)


class Detection(ContractModel):
    t_ms: int
    lat: float
    lon: float
    x: float
    z: float
    frp: float | None
    satellite: str
    instrument: Instrument
    confidence: str
    daynight: DayNight
    footprint_m: float


class DetectionsFile(ContractModel):
    detections: list[Detection]


class Perimeter(ContractModel):
    t_ms: int
    acres: float
    source: str
    rings: list[list[tuple[float, float]]]   # local x, z; <= 1500 vertices per perimeter; cumulative


class PerimetersFile(ContractModel):
    perimeters: list[Perimeter]


class TimeseriesFile(ContractModel):
    step_h: Literal[1]
    t_ms: list[int]                     # hourly, time_range.start_ms .. now_ms
    area_acres: list[float]
    growth_acres_per_h: list[float]
    ros_ch_per_h: list[float]
    detections_per_h: list[int]
    frp_mw_per_h: list[float] | None = Optional_()

    @model_validator(mode="after")
    def _lengths(self) -> "TimeseriesFile":
        n = len(self.t_ms)
        for name in ("area_acres", "growth_acres_per_h", "ros_ch_per_h", "detections_per_h", "frp_mw_per_h"):
            v = getattr(self, name)
            if v is not None and len(v) != n:
                raise ValueError(f"{name} has {len(v)} values, t_ms has {n}")
        return self


class Event(ContractModel):
    id: str
    type: EventType
    t_ms: int
    title: str
    detail: str
    x: float | None = Optional_()
    z: float | None = Optional_()
    confidence: EventConfidence
    source: str


class EventsFile(ContractModel):
    events: list[Event]


class AtFire(ContractModel):
    temp_c: list[float]
    rh_pct: list[float]
    dewpoint_c: list[float]
    wind_speed_ms: list[float]
    wind_dir_deg: list[float]           # FROM direction, degrees clockwise from north
    wind_gust_ms: list[float]
    precip_mm: list[float]
    fm1_pct: list[float]
    fm10_pct: list[float]
    fm100_pct: list[float]
    ffwi: list[float]                   # Fosberg Fire Weather Index
    flame_length_ft: list[float] | None = Optional_()          # added by spread/behavior.py
    ros_ch_per_h_potential: list[float] | None = Optional_()   # added by spread/behavior.py


class WeatherGrid(ContractModel):
    """4 x 4 weather grid. ``x``: the 4 column-centre x (west->east); ``z``: the 4 row-centre z (north->south);
    ``u_ms``/``v_ms`` flattened ``[t][j][i]`` (j row north->south, i column west->east), u east+, v north+."""

    nx: Literal[4]
    ny: Literal[4]
    x: list[float]
    z: list[float]
    u_ms: list[float]
    v_ms: list[float]


class WeatherFile(ContractModel):
    source: str                         # e.g. "open-meteo:gfs_hrrr"
    t_ms: list[int]                     # hourly
    at_fire: AtFire
    grid: WeatherGrid
    forecast_from_ms: int | None        # first hour that is forecast rather than (re)analysis

    @model_validator(mode="after")
    def _lengths(self) -> "WeatherFile":
        n = len(self.t_ms)
        for name in AtFire.model_fields:
            v = getattr(self.at_fire, name)
            if v is not None and len(v) != n:
                raise ValueError(f"at_fire.{name} has {len(v)} values, t_ms has {n}")
        g = self.grid
        if len(g.x) != g.nx or len(g.z) != g.ny:
            raise ValueError("grid.x / grid.z must have nx / ny entries")
        cells = g.nx * g.ny
        if len(g.u_ms) != n * cells or len(g.v_ms) != n * cells:
            raise ValueError(f"grid.u_ms / v_ms must have len(t_ms) * {cells} = {n * cells} values")
        return self


class ForecastModelInfo(ContractModel):
    engine: Literal["pyretechnics"]
    version: str
    surface_lw_ratio_model: str
    crown: bool
    spotting: bool
    spread_adjustment: float
    grid_res_m: float


class ForecastDriver(ContractModel):
    """Brief 7 (PLAN-7 4.1): one weather model behind a run, from the registry row at run time."""

    id: str                             # registry id (weather/registry.py), e.g. a registry ensemble id
    label: str                          # "ECMWF AIFS 51 (AI)"
    family: WeatherModelFamily
    issuer: str                         # "ECMWF"
    members: int
    grid_km: float
    step_h: int
    status: ModelStatus                 # registry status when the run was made
    credit: str                         # {year} filled in with the run's UTC issue year
    credit_url: str
    init_ms: int | None                 # model run time when the provider states it (Open-Meteo: null)


class ForecastWeather(ContractModel):
    source: str
    ensemble: EnsembleKind
    members: int
    drivers: list[ForecastDriver] | None = Optional_()   # brief 7; absent in older runs and for perturbed / none
    anchor: str | None = Optional_()                     # brief 7: the registry anchor id of the first forecast
                                                         # hour (registry.anchor_order()); every brief-7 run writes
                                                         # it (never None); absent = made before brief 7. A past
                                                         # window: hrrr, else gfs_seamless by convention (SPEC 5.5)
    anchor_label: str | None = Optional_()               # brief 7: "NOAA HRRR (3 km)"


class ForecastLayers(ContractModel):
    arrival_p10: LayerInfo
    arrival_p50: LayerInfo
    arrival_p90: LayerInfo
    burn_probability: LayerInfo
    flame_length_p50: LayerInfo
    burned_count_24h: LayerInfo | None = Optional_()     # brief 7: uint8 count of members burned by start + 24 h
    burned_count_48h: LayerInfo | None = Optional_()     # brief 7: same by start + 48 h


class ForecastSeries(ContractModel):
    t_ms: list[int]
    area_acres_p10: list[float]
    area_acres_p50: list[float]
    area_acres_p90: list[float]
    ros_ch_per_h_p50: list[float]

    @model_validator(mode="after")
    def _lengths(self) -> "ForecastSeries":
        n = len(self.t_ms)
        for name in ("area_acres_p10", "area_acres_p50", "area_acres_p90", "ros_ch_per_h_p50"):
            if len(getattr(self, name)) != n:
                raise ValueError(f"series.{name} length differs from t_ms")
        return self


class SkillEntry(ContractModel):
    lead_h: float
    sorensen: float
    observed_acres: float
    forecast_acres_p50: float
    growth_sorensen: float | None = Optional_()   # (R) brief 3 (CONTRACT 14.12.7): Sørensen of the new growth only


class ForecastManifest(ContractModel):
    run_id: str
    incident_id: str
    status: RunStatus
    error: str | None = Optional_()
    issued_ms: int
    start_ms: int
    horizon_h: int
    time_origin_ms: int
    model: ForecastModelInfo
    weather: ForecastWeather
    layers: ForecastLayers
    series: ForecastSeries
    skill: list[SkillEntry] | None = Optional_()   # historical runs only
    runtime_s: float
    warnings: list[str]


# ----------------------------------------------------------------------------------------------------------------
# SPEC 6 - HTTP API
# ----------------------------------------------------------------------------------------------------------------
class JobStatus(ContractModel):
    id: str
    kind: JobKind
    incident_id: str
    status: JobState
    progress: float                     # 0..1
    step: str
    message: str
    created_ms: int
    started_ms: int | None
    finished_ms: int | None
    error: str | None
    result: Any = None


class Aircraft(ContractModel):
    hex: str
    callsign: str | None
    registration: str | None
    type: str | None
    category: AircraftCategory
    is_fire_aircraft: bool
    reason: str
    lat: float
    lon: float
    x: float
    z: float
    alt_m: float | None
    agl_m: float | None
    gs_kt: float | None
    track_deg: float | None
    seen_s: float
    on_ground: bool


class HealthResponse(ContractModel):
    ok: bool
    version: str


class IncidentListRow(IncidentSummary):
    """A row of ``GET /api/incidents`` (BRIEF-2 O-R8): the summary plus the analysis area of a ready bundle."""

    bbox_lonlat: tuple[float, float, float, float] | None    # w, s, e, n of manifest.grid; null unless ready


class ListSource(ContractModel):
    """One source list behind ``GET /api/incidents`` (CONTRACT 14.1)."""

    id: RecordSource
    name: str                           # "CAL FIRE" | "NIFC WFIGS (IRWIN)"
    status: Literal["available", "unavailable"]
    retrieved_ms: int | None            # when Disaster Mapping fetched that list (never an issue time)
    reason: str | None                  # plain words when unavailable, or when stale
    stale: bool = False                 # CONTRACT 14.16: the list could not be refreshed; an older copy is shown


class IncidentListResponse(ContractModel):
    mode: Mode
    updated_ms: int
    incidents: list[IncidentListRow]
    year: int | None = Optional_()      # historical lists: the year listed
    sources: list[ListSource]           # brief 3 (14.1): which source lists answered; required since the integration


class IncidentDetailResponse(ContractModel):
    summary: IncidentSummary
    manifest: IncidentManifest | None
    job: JobStatus | None


class ForecastRequest(ContractModel):
    start_ms: int | None = None
    horizon_h: int = 72
    ensemble: EnsembleRequest = "auto"
    members: int | None = None


class AircraftResponse(ContractModel):
    updated_ms: int
    source: str                         # "adsb.lol", or "adsb.fi" (fallback while adsb.lol is unreachable)
    radius_nm: float
    aircraft: list[Aircraft]
    note: str | None = Optional_()      # e.g. why the list is empty (historical incident)


class LiveStatus(ContractModel):
    last_refresh_ms: int | None
    next_refresh_ms: int | None
    active_incidents: int | None        # null: unknown (the fire lists could not be reached; CONTRACT 14.16)
    detections_24h_ca: int | None       # kept for one release (brief 3)
    auto_build: bool
    detections_24h: int | None          # brief 3 (14.1): FIRMS feed rows of the last 24 h in the lower-48 states


# ----------------------------------------------------------------------------------------------------------------
# Brief 3 (CONTRACT 14.3, 14.4): point lookup and accuracy regions
# ----------------------------------------------------------------------------------------------------------------
Coverage = Literal["lower48", "alaska", "hawaii", "territory", "outside_us"]
AccuracyStatus = Literal["tested", "limited", "untested"]


class GeoCounty(ContractModel):
    fips: str
    name: str


class GeoLookup(ContractModel):
    """``GET /api/geo/lookup?lon=&lat=`` (CONTRACT 14.3)."""

    lon: float
    lat: float
    coverage: Coverage
    supported: bool                     # coverage == "lower48"
    state: str | None                   # USPS (lower 48 + DC only)
    state_name: str | None
    county: GeoCounty | None
    time_zone: str | None               # IANA; null when not supported
    time_zone_name: str | None          # "Mountain Time"
    note: str | None                    # the 14.14 coverage sentence when not supported, else null


class AccuracyFire(ContractModel):
    id: str
    name: str
    state: str
    n_leads: int
    growth_sorensen: float
    fuels_edition: str
    lfm_method: str
    era5_hours: float
    gfs_fill_hours: float | None = Optional_()   # hours where HRRR was missing and GFS filled it
    weather_source: str | None = Optional_()     # the bundle's verbatim weather source
    replaced: str | None = Optional_()           # the V 3 fire this one replaced and the failed check, else null
    growth_ratio_median: float | None = Optional_()   # this fire's median forecast / observed growth ratio


class AccuracyRegion(ContractModel):
    id: AccuracyRegionId
    name: str
    status: AccuracyStatus
    in_sample: bool | None = Optional_()
    seed: bool | None = Optional_()
    n_fires: int
    n_leads: int | None = Optional_()
    growth_sorensen: float | None = Optional_()  # mean over fires of each fire's mean growth Sørensen
    range: tuple[float, float] | None = Optional_()
    pooled_leads: float | None = Optional_()
    ignition_relative: float | None = Optional_()
    by_lead: dict[str, float] | None = Optional_()   # keys "12", "24", "48", "72"
    growth_ratio_median: float | None = Optional_()
    years: list[int] | None = Optional_()
    lfm_method: str | None = Optional_()
    fuels_editions: list[str] | None = Optional_()
    fuel_groups_tested: list[str] | None = Optional_()
    caveats: list[str] | None = Optional_()
    fires: list[AccuracyFire] | None = Optional_()


class AccuracyModelInfo(ContractModel):
    engine: str
    settings: str


class AccuracyMethod(ContractModel):
    metric: Literal["growth_sorensen"]
    forecast: str
    leads_h: list[float]
    aggregate: Literal["mean_of_fire_means"]
    min_fires: int
    min_leads: int
    weather: str
    starts: str
    secondary: str


class AccuracyAssignment(ContractModel):
    by: str
    split: dict[str, list[str]]
    fallback: str


class AccuracyRegionsResponse(ContractModel):
    """``GET /api/accuracy-regions``: ``regional_accuracy.json`` plus ``served_ms`` (CONTRACT 14.4)."""

    schema_version: Literal[1]
    generated_ms: int
    served_ms: int
    model: AccuracyModelInfo
    method: AccuracyMethod
    assignment: AccuracyAssignment
    regions: list[AccuracyRegion]       # all ten ids, always


# ----------------------------------------------------------------------------------------------------------------
# BRIEF-2 official endpoints (api/official.py; docs/redesign/CONTRACT.md section 13, official-backend)
# ----------------------------------------------------------------------------------------------------------------
OfficialStatus = Literal["available", "unavailable", "not_available_for_past_dates"]
OfficialKind = Literal["calfire", "fire_weather", "incident_record", "local_alerts"]       # brief 3 widened (14.5)
OfficialReasonCode = Literal["past_date", "upstream_error", "not_covered", "state_not_available"]   # brief 3 widened
AlertPhase = Literal["upcoming", "in_effect", "ended"]


class OfficialSource(ContractModel):
    name: str
    url: str
    credit: str
    license: str | None = Optional_()
    terms_url: str | None = Optional_()


class OfficialEnvelope(ContractModel):
    """The extras-style envelope shared by the official endpoints."""

    kind: OfficialKind
    status: OfficialStatus
    reason_code: OfficialReasonCode | None
    reason: str | None
    source: OfficialSource
    retrieved_ms: int | None            # when Disaster Mapping fetched it from the source
    source_updated_ms: int | None       # the source's own update time
    requested_at_ms: int | None
    now_ms: int
    incident_id: str | None
    caveats: list[str]


class CalFireCurrent(ContractModel):
    acres: float | None
    percent_contained: float | None
    is_active: bool
    final: bool
    updated_ms: int | None              # CAL FIRE's own "Updated"
    extinguished_ms: int | None         # CAL FIRE's "ExtinguishedDate"


class CalFireChange(ContractModel):
    updated_ms: int | None              # CAL FIRE's "Updated" of the new record
    seen_ms: int                        # when Disaster Mapping first saw it
    acres: tuple[float | None, float | None] | None = Optional_()                  # [old, new]
    percent_contained: tuple[float | None, float | None] | None = Optional_()
    is_active: tuple[bool, bool] | None = Optional_()
    final: tuple[bool, bool] | None = Optional_()


class CalFireOfficialResponse(OfficialEnvelope):
    incident_url: str | None
    agencies: str | None                # CAL FIRE's AgencyNames, verbatim
    current: CalFireCurrent | None
    changes: list[CalFireChange]        # oldest first
    recording_since_ms: int | None      # the baseline's seen_ms


class AlertVtec(ContractModel):
    office: str                         # e.g. "KLOX"
    phenomena: str                      # "FW"
    significance: str                   # "W" warning | "A" watch
    etn: int
    action: str                         # NEW CON EXT EXA EXB CAN UPG EXP COR ROU


class FireWeatherAlert(ContractModel):
    id: str
    url: str | None
    office_url: str | None
    event: str                          # "Red Flag Warning" | "Fire Weather Watch"
    vtec: AlertVtec | None
    sender_name: str | None
    sent_ms: int | None
    effective_ms: int | None
    onset_ms: int | None
    expires_ms: int | None
    ends_ms: int | None
    headline: str | None
    nws_headline: str | None
    description: str | None
    instruction: str | None
    area_desc: str | None
    ugcs: list[str]
    message_type: str | None            # CAP Alert | Update | Cancel; null for archived copies
    status: str
    covers_reported_location: bool | None
    nearest_km: float | None
    archived: bool
    phase: AlertPhase
    time_zone: str | None               # brief 3 (14.6): IANA zone of the alert's first zone, else its state's


class FireWeatherResponse(OfficialEnvelope):
    alerts: list[FireWeatherAlert]
    zones: dict[str, Any]               # GeoJSON FeatureCollection; properties ugc, name, alert_ids
    area_bbox: tuple[float, float, float, float] | None
    reported_location: tuple[float, float] | None    # lon, lat
    states_checked: list[str]           # brief 3 (14.6): the states this answer covers ([] = none could be checked)
    alert_states: list[str]             # brief 3 (14.6): the states with at least one alert here


# ----------------------------------------------------------------------------------------------------------------
# Brief 3 official endpoints (CONTRACT 14.5 incident record, 14.7 local officials' messages)
# ----------------------------------------------------------------------------------------------------------------
class IncidentRecordCurrent(ContractModel):
    name: str                           # verbatim
    acres: float | None
    percent_contained: float | None
    is_active: bool
    discovered_ms: int | None
    contained_ms: int | None
    controlled_ms: int | None
    out_ms: int | None
    updated_ms: int | None              # ModifiedOnDateTime_dt: the record's own update time
    ics209_report_ms: int | None


class IncidentRecordComplex(ContractModel):
    name: str
    id: str | None


class IncidentRecordResponse(OfficialEnvelope):
    """``GET /api/official/incident-record?incident=<id>`` (kind "incident_record", CONTRACT 14.5)."""

    kind: Literal["incident_record"]
    record_source: Literal["wfigs"]
    irwin_id: str | None
    unique_fire_id: str | None
    publisher: Literal["NIFC WFIGS (IRWIN)"]
    agency_code: str | None             # protecting-agency code, verbatim
    agency: str | None                  # its plain name (nwcg_agency_codes.json); null when the code is unknown
    protecting_unit: str | None
    state: str | None
    county: str | None
    time_zone: str
    incident_url: str | None            # the all-years layer's f=html query by IrwinID (https)
    dataset_url: str                    # the NIFC Open Data item page ("about this source")
    current: IncidentRecordCurrent | None
    complex: IncidentRecordComplex | None
    changes: list[Any] = Field(max_length=0)   # history outside California is deferred: always []
    recording_since_ms: None


LocalChannel = Literal["nws_api", "openfema_archive"]


class LocalAlert(ContractModel):
    id: str                             # the CAP identifier, verbatim
    channel: LocalChannel
    archived: bool
    event: str                          # verbatim ("Fire Warning", "Evacuation Immediate")
    event_code: str                     # FRW | EVI | SPW | CDW | CEM | LAE
    message_type: Literal["Alert", "Update", "Cancel"] | None
    references: list[str]
    sender_name: str | None             # verbatim; never the operator's sender address
    sender_is_platform: bool
    sent_ms: int | None
    effective_ms: int | None
    onset_ms: int | None
    expires_ms: int | None
    headline: str | None
    description: str | None
    instruction: str | None
    wea_text: str | None
    wea_long_text: str | None
    web: str | None                     # https only; the issuer's own link
    source_url: str                     # always set, https: where this copy of the message can be read
    area_desc: str | None
    same_codes: list[str]
    ugcs: list[str]
    polygon: dict[str, Any] | None      # GeoJSON Polygon, or MultiPolygon when an archived message had several areas
    match: Literal["polygon", "county"]
    covers_reported_location: bool | None
    nearest_km: float | None
    time_zone: str | None               # IANA of its area
    phase: AlertPhase                   # relative to at_ms when given, else to now


class LocalChannelStatus(ContractModel):
    id: LocalChannel
    status: Literal["available", "unavailable", "pending", "not_checked"]
    retrieved_ms: int | None
    source_updated_ms: int | None
    reason: str | None


class LocalAlertCounty(ContractModel):
    fips: str
    name: str
    state: str


class LocalAlertsResponse(OfficialEnvelope):
    """``GET /api/official/local-alerts`` (kind "local_alerts", CONTRACT 14.7)."""

    kind: Literal["local_alerts"]
    alerts: list[LocalAlert]
    channels: list[LocalChannelStatus]
    area_bbox: tuple[float, float, float, float] | None
    reported_location: tuple[float, float] | None
    counties: list[LocalAlertCounty]    # the counties searched (SAME matching)


# ----------------------------------------------------------------------------------------------------------------
# Brief 5: floods (docs/redesign/CONTRACT.md section 16; TS mirror web/src/api/floodTypes.ts, re-exported by
# web/src/api/types.ts). Floods live beside fires: own ids, folder, routes and models; no fire model or union changes.
# Inline TS object types get a named Python model here (FloodTimeRange, FloodManifestFiles, GaugeImpact, ...);
# tests/test_flood_contracts.py checks field names, optionality and every string-literal union against the TS file.
# ----------------------------------------------------------------------------------------------------------------
Hazard = Literal["fire", "flood"]
FloodKind = Literal["river", "flash", "areal"]
FloodLevel = Literal["warning", "advisory", "watch", "gauge_only"]
FloodStatus = Literal["active", "inactive"]             # internal: never shown as a word in the UI
FloodCategory = Literal["action", "minor", "moderate", "major"]
GaugeCategory = Literal[                                 # NWPS / riv_gauges category values, verbatim
    "no_flooding", "action", "minor", "moderate", "major", "not_defined", "low_threshold",
    "obs_not_current", "out_of_service", "fcst_not_current", "unknown",
]
StartedBasis = Literal["nws_product", "gauge", "first_seen"]
FloodSourceId = Literal["nws_alerts", "nwps_gauges", "rfc_forecasts", "iem_archive"]
FloodAlertPhase = AlertPhase                             # same values: upcoming | in_effect | ended
FloodBundleStatus = BundleStatus
FloodManifestStatus = ManifestStatus
ResolvedFrom = Literal["live", "year", "alias", "bundle", "last_known"]
PastRule = Literal["moderate_or_worse", "fallback"]


class FloodVtec(ContractModel):
    office: str                         # "KABQ"
    phenomena: str                      # "FL" | "FA" | "FF"
    significance: str                   # "W" | "Y" | "A"
    etn: int
    action: str                         # NEW CON EXT EXA EXB CAN EXP UPG COR ROU
    year: int                           # ETN restarts each year: part of the key


class FloodProductRef(ContractModel):
    id: str                             # CAP id (live) or IEM product id (archived)
    event: str                          # NWS event name verbatim ("Flood Warning")
    vtec_key: str | None                # "KABQ.FL.W.0019.2026"
    sender_name: str | None             # "NWS Albuquerque NM"
    phase: FloodAlertPhase
    sent_ms: int | None
    onset_ms: int | None
    ends_ms: int | None                 # ends ?? eventEndingTime ?? expires
    emergency: bool                     # Flash Flood Emergency tag
    damage_threat: str | None           # flashFloodDamageThreat verbatim ("CONSIDERABLE", "CATASTROPHIC")
    gauge_lids: list[str]               # H-VTEC NWSLI(s) linked to this product; [] when none
    url: str | None                     # the alert's page (api.weather.gov) or the archived product
    archived: bool


class FloodGaugeRef(ContractModel):
    lid: str                            # NWS id ("SHRN5")
    name: str                           # verbatim ("San Juan River at Shiprock")
    waterbody: str | None               # riv_gauges waterbody verbatim
    state: str | None
    lat: float
    lon: float
    observed_category: GaugeCategory
    observed_value: float | None        # stage
    unit: str | None                    # "ft"
    observed_ms: int | None
    forecast_category: GaugeCategory | None   # null: not a forecast point
    forecast_max_value: float | None
    forecast_max_ms: int | None
    forecast_issued_ms: int | None
    url: str                            # https://water.noaa.gov/gauges/<lid lower case>


class FloodSummary(ContractModel):
    id: str
    hazard: Literal["flood"]
    name: str
    kind: FloodKind
    level: FloodLevel
    emergency: bool
    status: FloodStatus
    mode: Mode
    year: int
    started_ms: int
    started_basis: StartedBasis
    updated_ms: int | None              # newest product or member gauge reading
    expires_ms: int | None              # latest end of the products in effect ("NWS warning until")
    last_product_ms: int | None         # newest NWS product's sent time
    ended_ms: int | None                # internal; never labelled "ended"
    lat: float                          # primary gauge, else the largest polygon's representative point
    lon: float
    bbox_lonlat: tuple[float, float, float, float]
    state: str | None                   # USPS code of the point (48 states + "DC")
    states: list[str]
    county: str | None
    time_zone: str                      # IANA (regions.time_zone_at), never NWPS's POSIX zone
    rivers: list[str]
    primary_gauge: FloodGaugeRef | None
    gauges: list[FloodGaugeRef]         # member gauges at action or above, primary first
    gauges_in_flood: int                # observed minor or worse
    max_category: FloodCategory | None  # highest observed or NWS-forecast category among members
    products: list[FloodProductRef]     # in effect or upcoming (live; "ended" once the flood left the lists); every product (past)
    offices: list[str]                  # "KABQ"
    bundle_status: FloodBundleStatus
    bundle_built_ms: int | None
    aliases: list[str]
    synthetic: bool                     # fixture-flood and the fixture server's list rows
    caveat: str | None                  # level gauge_only: GAUGE_ONLY_CAVEAT, GAUGE_ONLY_COASTAL_CAVEAT (a tide or
    #                                     lake gauge) or ALERTS_UNAVAILABLE (NWS not read); else null


class FloodListSource(ContractModel):
    id: FloodSourceId
    name: str                           # "National Weather Service", "NOAA National Water Prediction Service (NWS)", ...
    status: Literal["available", "unavailable"]
    retrieved_ms: int | None
    reason: str | None                  # FLOOD_NWS_DOWN etc.; the stale reason when stale
    stale: bool


class FloodListResponse(ContractModel):
    hazard: Literal["flood"]
    mode: Mode
    updated_ms: int
    year: int | None = Optional_()                  # historical lists
    past_rule: PastRule | None = Optional_()        # historical: PAST_RULE or PAST_RULE_FALLBACK (PLAN-5 3.6)
    preparing: bool | None = Optional_()            # historical: the one-time year build is still running
    floods: list[FloodSummary]          # ordered by floodRank (CONTRACT 16.8); includes level 'watch'
    sources: list[FloodListSource]
    products_in_effect: int | None      # NWS flood products in effect in the lower 48 (null when NWS could not be read)


class FloodLiveStatus(ContractModel):
    last_refresh_ms: int | None
    next_refresh_ms: int | None
    active_floods: int | None           # null: unknown (lists down), never 0 for unknown
    gauges_in_flood: int | None
    auto_build: bool


# --- 16.3 the flood bundle -----------------------------------------------------------------------------------------
FloodLayerId = Literal["terrain", "naip", "water_forecast", "floodplain", "water_satellite", "water_model", "warnings", "gauges"]
LayerState = Literal["ok", "unavailable", "not_configured", "not_covered", "not_available_for_past_dates"]


class FloodLayerStatus(ContractModel):
    status: LayerState
    reason: str | None                  # a CONTRACT 16.14 text
    source: str                         # credit line (16.15)
    time_ms: int | None                 # the layer's own time (image time, forecast reference time, ...)


class FloodTimeRange(ContractModel):
    """``FloodManifest.time_range`` (an inline object in TS)."""

    start_ms: int
    end_ms: int
    now_ms: int


class FloodManifestFiles(ContractModel):
    """``FloodManifest.files`` (an inline object in TS)."""

    warnings: str                       # "warnings.json"
    gauges: str                         # "gauges.json"
    satellite: str | None               # "satellite.json"
    satellite_image: str | None         # "satellite.png"
    maps: dict[str, str]                # "rfc_fim" -> "maps/rfc_fim.geojson", "catfim_ZZRF1_moderate" -> ..., "nfhl" -> ...
    #                                     brief 6: "flowlines" -> "maps/flowlines.geojson" (NWM river lines, HAND input)
    model: dict[str, str]               # "nwm_analysis" -> ..., "nwm_series_ZZRF1" -> ...
    # brief 6 (additive): "timeline.json" (FloodTimelineResponse frozen at build); absent in brief-5 bundles
    timeline: str | None = Optional_()


# --- brief 6: 3D terrain products of the flood bundle (manifest.terrain3d; SPEC 5.4) ------------------------------
TerrainProductKind = Literal["hand", "depth"]


class FloodRelief(ContractModel):
    """Relief of the flood's area and the suggested height boost (SPEC 5.4.1; ``copy_time.RELIEF_RULE``)."""

    area: Literal["water", "grid"]      # ground near the mapped water, or the whole grid when there is none
    area_note: str                      # RELIEF_AREA_WATER | RELIEF_AREA_GRID
    cells: int                          # grid cells measured
    min_m: float
    max_m: float
    p05_m: float
    p95_m: float
    range_m: float                      # p95_m - p05_m
    width_m: float                      # the 3D area's width (grid extent)
    exaggeration: float                 # suggested height boost: 1.5 | 2 | 3 | 5 | 8 | 10
    rule: str                           # RELIEF_RULE, written down
    # review BTD-R4 (additive): false when even x10 leaves the middle 90% under 2% of the width (a very flat
    # floodplain still looks flat at the default; the web may suggest a larger boost or the closer framing)
    target_reached: bool | None = Optional_()


class FloodTerrainStats(ContractModel):
    """Values of one HAND or depth raster over its cells with a value."""

    cells: int
    area_km2: float
    p50_m: float
    p90_m: float
    max_m: float


class FloodTerrainProduct(ContractModel):
    """One raster of the 3D view: ``hand`` or a ``depth`` estimate of one mapped water layer."""

    key: str                            # "hand" | "depth_satellite" | "depth_forecast"
    kind: TerrainProductKind
    layer: str | None                   # manifest.layers key (uint8 decimetres, FloodTerrain3d encoding); null: not made
    status: LayerState                  # ok | unavailable | not_covered
    reason: str | None                  # why it is missing (copy_time texts)
    label: str                          # HAND_LABEL | DEPTH_LABEL
    caveat: str                         # HAND_CAVEAT | DEPTH_CAVEAT
    method: str                         # HAND_METHOD | DEPTH_METHOD, plain words
    citation: str                       # HAND_CITATION | DEPTH_CITATION
    source_layer: str | None            # "elevation" (hand), "water_satellite" | "water_forecast" (depth)
    source: str                         # what it is made from, with the source layer's own time
    time_ms: int | None                 # the source layer's own time (image time, forecast reference time)
    stats: FloodTerrainStats | None


class FloodTerrain3d(ContractModel):
    version: Literal[1]
    relief: FloodRelief | None          # null without elevation
    hand: FloodTerrainProduct
    depth: list[FloodTerrainProduct]    # satellite first, then the NWS forecast flooded area
    # every hand / depth raster is uint8 on the render grid: metres = value * scale_m; top_code means top_code * scale_m
    # or more; nodata = no value there (outside the mapped water, far from a channel)
    scale_m: float                      # 0.1
    top_code: int                       # 254 (25.4 m or more)
    nodata: int                         # 255
    built_ms: int


class FloodManifest(ContractModel):
    schema_version: Literal[1]
    id: str
    hazard: Literal["flood"]
    name: str
    mode: Mode
    status: FloodManifestStatus
    summary: FloodSummary               # frozen at build
    time_origin_ms: int                 # = time_range.start_ms (kept so the fire grid helpers work)
    time_range: FloodTimeRange
    grid: ManifestGrid                  # fire = render (unused for floods)
    aoi_note: str | None                # "Cut to 60 km around the primary gauge" when cut
    layers: dict[str, LayerInfo]
    layer_status: dict[FloodLayerId, FloodLayerStatus]
    files: FloodManifestFiles
    data_sources: list[DataSource]
    warnings: list[str]
    built_ms: int                       # also the cache-buster (?v=built_ms)
    # brief 5 backend-flood-live (additive): when the flood live loop last appended NWS product versions or gauge
    # readings to warnings.json / gauges.json (built_ms stays; absent or null: never since the build)
    refreshed_ms: int | None = Optional_()
    # brief 6 (additive): relief statistics, height above the river (HAND) and depth estimates (FwDET) for the 3D view;
    # absent in brief-5 bundles
    terrain3d: FloodTerrain3d | None = Optional_()


class FloodDetailResponse(ContractModel):
    summary: FloodSummary               # summary.id is the canonical id (may differ from the requested id after a merge)
    manifest: FloodManifest | None
    job: JobStatus | None               # job.incident_id carries the flood id
    resolved_from: ResolvedFrom         # PLAN-5 3.2 rule 13: live -> year -> alias -> bundle -> last_known -> 404


# --- 16.4 official flood answers (alerts, gauges, maps) ------------------------------------------------------------
FloodOfficialKind = Literal["flood_alerts", "river_gauges", "flood_map"]
FloodReasonCode = Literal["past_date", "upstream_error", "not_covered", "not_in_lower48", "unknown_flood"]   # | null


class FloodEnvelope(ContractModel):
    """The fire OfficialEnvelope's fields, with flood kinds and reason codes (fire unions are not widened)."""

    kind: FloodOfficialKind
    status: OfficialStatus              # 'available' | 'unavailable' | 'not_available_for_past_dates'
    reason_code: FloodReasonCode | None
    reason: str | None
    source: OfficialSource
    retrieved_ms: int | None
    source_updated_ms: int | None
    requested_at_ms: int | None
    now_ms: int
    flood_id: str | None
    synthetic: bool                     # fixture-flood
    caveats: list[str]                  # CONTRACT 16.14 texts


class FloodHvtec(ContractModel):
    nwsli: str                          # "SHRN5"; "00000" is never returned (null hvtec instead)
    severity: Literal["N", "0", "1", "2", "3", "U"]
    cause: str                          # "ER", "SM", "RS", "DM", "IJ", ...
    begin_ms: int | None
    crest_ms: int | None
    end_ms: int | None
    record: str                         # "NO" | "NR" | "UU" | "OO"


class FloodAlert(ContractModel):
    id: str
    url: str | None
    office_url: str | None
    event: str                          # verbatim
    vtec: FloodVtec | None
    hvtec: FloodHvtec | None
    sender_name: str | None
    sent_ms: int | None
    effective_ms: int | None
    onset_ms: int | None
    expires_ms: int | None
    ends_ms: int | None
    headline: str | None                # verbatim, line breaks kept
    nws_headline: str | None
    description: str | None
    instruction: str | None
    area_desc: str | None
    ugcs: list[str]
    message_type: str | None            # Alert | Update | Cancel; null for archived copies
    status: str
    phase: FloodAlertPhase
    archived: bool
    time_zone: str | None               # IANA zone of the issuing area
    emergency: bool
    damage_threat: str | None
    detection: str | None               # flashFloodDetection verbatim ("RADAR INDICATED", "OBSERVED")
    geometry: dict[str, Any] | None     # the product polygon; null for zone-based products (see zones)
    covers_point: bool | None           # with ?bbox= of a point query: the point is inside
    flood_ids: list[str]                # listed floods this product belongs to


class FloodAlertsResponse(FloodEnvelope):
    kind: Literal["flood_alerts"]
    alerts: list[FloodAlert]            # Emergency first, then warnings, advisories, watches; newest first within
    zones: dict[str, Any]               # GeoJSON FeatureCollection; properties {ugc, name, alert_ids}
    area_bbox: tuple[float, float, float, float] | None
    states_checked: list[str]


class GaugeThresholds(ContractModel):
    unit: str
    action: float | None
    minor: float | None
    moderate: float | None
    major: float | None


class GaugeReading(ContractModel):
    value: float | None
    unit: str | None
    flow: float | None
    flow_unit: str | None
    category: GaugeCategory
    valid_ms: int | None


class GaugeForecast(ContractModel):
    category: GaugeCategory | None
    max_value: float | None
    max_ms: int | None
    issued_ms: int | None
    producer: str | None                # RFC code "CBRFC"
    producer_name: str | None           # "Colorado Basin River Forecast Center"
    issuer: str | None                  # WFO "ABQ"
    url: str | None
    # The highest forecast value is at the last forecast step (or rfc_max_forecast's max_value_timestep is the last
    # step, or the H-VTEC crest is 000000T0000Z): not a crest; the web says FORECAST HIGH, "still forecast to rise".
    crest_at_end: bool


class GaugeSeries(ContractModel):
    """Rows ``[valid_ms, stage | None, flow | None]``."""

    observed: list[tuple[int, float | None, float | None]]
    forecast: list[tuple[int, float | None, float | None]]
    forecast_issued_ms: int | None
    stage_unit: str | None
    flow_unit: str | None


class GaugeImpact(ContractModel):
    """``RiverGauge.impacts[]`` (an inline object in TS): NWPS flood.impacts, verbatim."""

    stage: float
    statement: str


class GaugeAttribution(ContractModel):
    """``RiverGauge.data_attribution[]`` (an inline object in TS)."""

    text: str                           # "Observations courtesy of U.S. Geological Survey"
    url: str | None


class RiverGauge(ContractModel):
    lid: str
    usgs_id: str | None
    reach_id: str | None                # NWM reach (for nwm_series)
    name: str
    waterbody: str | None
    state: str | None
    county: str | None
    time_zone: str                      # IANA
    lat: float
    lon: float
    url: str
    rfc: str | None
    wfo: str | None
    member: bool                        # member of the flood (vs nearby)
    is_forecast_point: bool
    thresholds: GaugeThresholds | None  # null: NWS has not set flood stages
    observed: GaugeReading
    forecast: GaugeForecast | None
    series: GaugeSeries | None = Optional_()             # with ?series=1
    impacts: list[GaugeImpact] | None = Optional_()      # verbatim (NWPS flood.impacts)
    forecast_reliability: str | None = Optional_()
    hydronotes: list[str] | None = Optional_()
    data_attribution: list[GaugeAttribution]


class RiverGaugesResponse(FloodEnvelope):
    kind: Literal["river_gauges"]
    gauges: list[RiverGauge]            # members first (primary first), then nearby by distance (riv_gauges envelope)
    area_bbox: tuple[float, float, float, float] | None


FloodMapKind = Literal["rfc_fim", "catfim", "nfhl"]
NfhlAvailability = Literal["mapped", "no_digital_map", "unknown"]


class FloodMapStats(ContractModel):
    """``FloodMapResponse.stats`` (an inline object in TS)."""

    area_km2: float


class FloodMapResponse(FloodEnvelope):
    kind: Literal["flood_map"]
    map: FloodMapKind
    features: dict[str, Any]            # GeoJSON FeatureCollection, simplified
    reference_ms: int | None            # rfc_fim reference_time (forecast base)
    updated_ms: int | None              # service update_time
    # rfc_fim: union area of the polygons on the flood's member gauges' reaches (layer-3 feature_id join), never a bbox
    # crop; null when the join fails. Disaster Mapping's measurement, includes the river channel; shown in Command only.
    stats: FloodMapStats | None
    coverage_note: str                  # RFC_FIM_NOTE | CATFIM_NOTE | NFHL_NOTE
    outside_note: str | None            # RFC_FIM_OUTSIDE (rfc_fim)
    experimental: bool                  # true for rfc_fim and catfim
    category: FloodCategory | None      # catfim
    min_zoom: float | None              # always null: GeoJSON has no zoom limit
    availability: NfhlAvailability | None = Optional_()   # nfhl: layer 0; NFHL_OUTSIDE only when 'mapped'
    effective_min_ms: int | None = Optional_()            # nfhl: oldest FIRM panel EFF_DATE over the area (layer 3)
    effective_max_ms: int | None = Optional_()            # nfhl: newest


# --- 16.5 satellite water ------------------------------------------------------------------------------------------
SatelliteLogin = Literal["not_configured", "configured", "refused"]
SatelliteReasonCode = Literal["upstream_error", "no_image", "before_archive", "not_configured", "login_refused"]   # | null


class SatelliteGranule(ContractModel):
    id: str                             # NASA granule id / title
    product: Literal["DSWx-HLS", "DSWx-S1"]
    platform: str | None                # "Sentinel-2B", "Landsat 9", "Sentinel-1A"
    acquired_ms: int                    # the image time (shown); never the production time
    produced_ms: int | None
    cloud_pct: float | None             # over the flood's area (measured), null for S1
    route: Literal["earthdata_gis", "podaac", "gibs"]
    url: str | None                     # NASA page or search link


class SatelliteImage(ContractModel):
    """``SatelliteWaterResponse.image`` (an inline object in TS)."""

    url: str                            # "/api/floods/{id}/satellite.png?granule=..."
    bounds_lonlat: tuple[float, float, float, float]


class SatelliteTiles(ContractModel):
    """``SatelliteWaterResponse.tiles`` (an inline object in TS): the GIBS picture fallback."""

    url_template: str
    date: str
    max_zoom: int


class SatelliteStats(ContractModel):
    """``SatelliteWaterResponse.stats`` (an inline object in TS): measured only."""

    area_km2: float
    water_km2: float
    partial_km2: float
    cloud_pct: float
    nodata_pct: float


class SatelliteWaterResponse(ContractModel):
    kind: Literal["satellite_water"]
    status: OfficialStatus
    reason_code: SatelliteReasonCode | None
    reason: str | None                  # SAT_UNAVAILABLE etc.
    login: SatelliteLogin               # never the token
    login_note: str | None              # SAT_NOT_SET_UP | SAT_LOGIN_REFUSED | null
    measured: bool                      # false for the GIBS picture
    granules: list[SatelliteGranule]    # the image shown first
    image: SatelliteImage | None
    tiles: SatelliteTiles | None
    stats: SatelliteStats | None
    source: OfficialSource
    retrieved_ms: int | None
    now_ms: int
    flood_id: str | None
    synthetic: bool
    caveats: list[str]                  # SAT_CAVEAT always


# --- brief 6: a flood's time history (GET /api/floods/{id}/timeline; bundle timeline.json; SPEC 8.11) ------------
PassView = Literal["clear", "partly_hidden", "no_view", "unknown"]
PassStatsOver = Literal["map_area", "bundle_grid"]


class FloodPassImage(ContractModel):
    url: str                            # "/api/floods/{id}/passes/{key}.png?area=<hash>"
    bounds_lonlat: tuple[float, float, float, float]


class FloodPass(ContractModel):
    """One satellite pass over the flood's area (the tiles of one overpass, locked: the image time is exact)."""

    key: str                            # "DSWx-HLS_20261029T1756_L9" (URL-safe)
    product: Literal["DSWx-HLS", "DSWx-S1"]
    platform: str | None                # "Landsat 9", "Sentinel-2C", "Sentinel-1A"
    acquired_ms: int                    # the image time
    route: Literal["earthdata_gis", "podaac"]
    granules: list[str]                 # NASA granule ids
    url: str | None                     # NASA search page of the first granule
    view: PassView                      # clear: saw >= 50 % clearly; partly_hidden; no_view: < 1 %; unknown: not read
    usable: bool                        # view clear or partly_hidden; a no_view pass is listed, never drawn as water
    clear_pct: float | None             # share of the area seen clearly (not cloud, not no data)
    cloud_pct: float | None
    nodata_pct: float | None            # no data and outside the pass's tiles
    water_km2: float | None             # open water seen (includes the river's normal water)
    partial_km2: float | None
    image: FloodPassImage | None        # the 2D PNG (route answers, usable passes only)
    layer: str | None                   # bundle: manifest.layers key of its classes on the render grid
    caveat: str | None                  # SAT_CAVEAT of this pass, or PASS_NO_VIEW; null while unknown
    # review BTD-R3 (additive): bundle: manifest.layers key of this pass's FwDET depth estimate ("depth_pass_<key>",
    # uint8 0.1 m, 255 outside its water; FloodTerrain3d encoding); null: no depth surface for this pass
    depth_layer: str | None = Optional_()


class FloodPassHistory(ContractModel):
    status: OfficialStatus
    reason_code: SatelliteReasonCode | None
    reason: str | None
    login: SatelliteLogin               # never the token
    login_note: str | None
    source: OfficialSource
    # review BTD-R8 (additive): one source per (product, route) among the listed passes, each with its exact credit
    sources: list[OfficialSource] | None = Optional_()
    retrieved_ms: int | None
    start_ms: int                       # the window searched
    end_ms: int
    complete: bool                      # false: some passes are still being read (view unknown); ask again
    truncated: bool                     # more passes than listed (the oldest left out)
    stats_over: PassStatsOver           # route: the 2D map area; bundle: the render grid
    passes: list[FloodPass]             # oldest first
    shown_key: str | None               # the pass the satellite layer shows by default
    caveats: list[str]                  # PASSES_NOTE always


class FloodTimelineProduct(FloodAlert):
    """One version of one NWS product (verbatim, its own issuer, times and link) with its place in time."""

    vtec_key: str | None                # "KMLB.FL.W.0003.2026"
    replaced_ms: int | None             # issue time of the next version of the same event
    shown_from_ms: int | None           # its issue time
    shown_until_ms: int | None          # min(its own end, replaced_ms); its issue time for CAN / UPG; null: open


class FloodProductHistory(FloodEnvelope):
    kind: Literal["flood_alerts"]
    products: list[FloodTimelineProduct]   # every version, oldest first
    zones: dict[str, Any]               # GeoJSON FeatureCollection; properties {ugc, name, alert_ids}
    archive_source: OfficialSource | None  # the IEM archive when archived versions are included
    complete: bool                      # false: some events could not be read yet (Disaster Mapping's own limit)


class FloodTimelineResponse(ContractModel):
    kind: Literal["flood_timeline"]
    flood_id: str
    now_ms: int
    start_ms: int
    end_ms: int
    passes: FloodPassHistory            # observation (NASA), never merged with the NWS products
    products: FloodProductHistory       # official (NWS)
    synthetic: bool


# --- 16.6 model output (National Water Model) ----------------------------------------------------------------------
ModelKind = Literal["nwm_analysis", "nwm_5day", "nwm_high_flow", "nwm_series"]


class ModelSeries(ContractModel):
    name: Literal["analysis_assimilation", "short_range", "medium_range_blend"]
    reference_ms: int                   # model run time
    unit: Literal["ft3/s"]
    points: list[tuple[int, float]]     # [valid_ms, flow]


class ModelOutputResponse(ContractModel):
    """Deliberately not a FloodEnvelope: model output is never official information."""

    kind: ModelKind
    model_output: Literal[True]
    label: str                          # MODEL_LABEL
    status: OfficialStatus
    reason: str | None
    source: OfficialSource              # NOAA/NWS National Water Center, National Water Model
    retrieved_ms: int | None
    reference_ms: int | None
    updated_ms: int | None
    features: dict[str, Any] | None     # map kinds; nwm_high_flow features carry recur_cat verbatim (an AEP in percent)
    series: list[ModelSeries] | None    # nwm_series
    reach_id: str | None
    lid: str | None
    now_ms: int
    flood_id: str | None
    synthetic: bool
    caveats: list[str]                  # MODEL_CAVEAT always


# ----------------------------------------------------------------------------------------------------------------
# Brief 7 (PLAN-7 section 4, CONTRACT 18.1): weather models, model comparison and outlook, forecast ledger, scorecard.
# TypeScript mirror: web/src/api/modelTypes.ts (re-exported by types.ts); prose: SPEC 5.5. Checked by
# backend/tests/test_model_contracts.py. The fire-type changes (ForecastDriver, ForecastWeather.drivers / anchor /
# anchor_label, ForecastLayers.burned_count_*, ForecastSummary.anchor) sit with the fire types above.
# ----------------------------------------------------------------------------------------------------------------
class WeatherModelInfo(ContractModel):
    """``GET /api/weather-models``: one row per allowed registry model (a not-allowed row is never served: D1)."""

    id: str
    label: str                          # "ECMWF AIFS 51 (AI)"
    short_label: str                    # "AIFS"
    long_label: str                     # "ECMWF AIFS ensemble, 51 runs (AI model)"
    issuer: str
    family: WeatherModelFamily
    role: WeatherModelRole
    members: int
    grid_km: float
    step_h: int                         # the model's own time step; the provider may fill the hours between
    reach_h: int
    provider: str                       # "open-meteo"
    credit: str
    credit_url: str
    terms_url: str
    terms_checked: str                  # "2026-12-10"
    status: ModelStatus
    selectable: bool                    # may be chosen as a fire-forecast ensemble (role "ensemble")
    note: str | None
    has_gusts: bool
    history_days: int | None            # what the provider keeps (ensembles about 90); null = an archive exists


class WeatherModelsResponse(ContractModel):
    models: list[WeatherModelInfo]
    anchor_order: list[str]             # registry.anchor_order(): HRRR, then RRFS, then GFS
    served_ms: int


class CompareBand(ContractModel):
    p10: list[float | None]
    p50: list[float | None]
    p90: list[float | None]


CompareModelState = Literal["ok", "unavailable"]
CompareVariable = Literal["wind", "rh", "temp"]
CompareState = Literal["ok", "live_only", "unavailable"]


class CompareModel(ContractModel):
    id: str
    label: str
    family: WeatherModelFamily
    role: WeatherModelRole
    status: ModelStatus
    members: int
    grid_km: float
    step_h: int
    state: CompareModelState
    reason: str | None                  # a PLAN-7 6.1 sentence when unavailable
    fetched_ms: int | None
    wind_ms: CompareBand | None         # each array has len(t_ms) values; null outside the model's reach
    rh_pct: CompareBand | None
    temp_c: CompareBand | None
    precip_mm: CompareBand | None


class CompareFamilyDay(ContractModel):
    family: WeatherModelFamily
    models: list[str]                   # registry ids pooled in this family that day
    wind_p50_max_ms: float | None
    rh_p50_min_pct: float | None
    temp_p50_max_c: float | None


class CompareDay(ContractModel):
    date: str                           # "2026-12-11", local date in the fire's time zone
    start_ms: int
    end_ms: int
    families: list[CompareFamilyDay]
    disagree: list[CompareVariable]     # [] when middles are within the thresholds or a family is missing
    complete: bool                      # both families have data at every sample hour of the day


class CompareThresholds(ContractModel):
    wind_ms: float                      # 3.0
    rh_pct: float                       # 10.0
    temp_c: float                       # 3.0
    sample_hours_utc: list[int]         # [0, 6, 12, 18]: the hours days are compared at (D5, F7)


class ModelCompareResponse(ContractModel):
    incident_id: str
    state: CompareState
    reason: str | None
    lat: float
    lon: float
    time_zone: str
    t_ms: list[int]                     # hourly, from the current whole hour to +240 h
    models: list[CompareModel]
    days: list[CompareDay]
    thresholds: CompareThresholds
    source: str                         # "open-meteo" | "fixture:synthetic"
    fetched_ms: int | None
    expires_ms: int | None


class OutlookThresholds(ContractModel):
    rh_max_pct: float                   # 15.0
    wind_min_ms: float                  # 6.7056 (15 mph exactly: N6)


class OutlookModelDay(ContractModel):
    model_id: str
    members: int
    members_dry_windy: int | None       # runs with >= 1 dry-and-windy hour that day; null = no data that day
    ffwi_p50_max: float | None
    wind_p90_max_ms: float | None
    rh_p10_min_pct: float | None


class OutlookDay(ContractModel):
    date: str
    start_ms: int
    end_ms: int
    models: list[OutlookModelDay]


class OutlookModel(ContractModel):
    id: str
    label: str
    family: WeatherModelFamily
    status: ModelStatus
    members: int


class FireWeatherOutlookResponse(ContractModel):
    incident_id: str
    state: CompareState
    reason: str | None
    time_zone: str
    thresholds: OutlookThresholds
    models: list[OutlookModel]
    days: list[OutlookDay]              # 10 local days starting today
    source: str
    fetched_ms: int | None


# --- 4.3 ledger and scorecard ------------------------------------------------------------------------------------
LedgerHazard = Literal["fire", "flood", "weather"]
LedgerProduct = Literal["spread_ensemble", "gauge_forecast", "nwm_series", "weather_at_fire"]
LedgerKind = Literal["model", "official"]
LedgerRecordStatus = Literal["recorded", "thinned", "removed"]
LedgerMode = Literal["live", "historical"]   # D15: made before the period happened, or a back-test made afterwards


class LedgerFile(ContractModel):
    name: str
    bytes: int
    sha256: str


class LedgerRecord(ContractModel):
    id: str                             # "fire/<incident>/<run_id>", "flood/<flood>/<NWSLI>/<issued_ms>", ...
    hazard: LedgerHazard
    product: LedgerProduct
    kind: LedgerKind
    mode: LedgerMode
    where_id: str                       # incident or flood id
    where_name: str | None
    region: str | None                  # accuracy region id for fires, else null
    issuer: str
    source: str                         # verbatim source string of the forecast
    models: list[str]                   # registry ids (drivers and anchor); [] for official products
    providers: list[str]                # "open-meteo", "nws", "noaa-nwm": what removal by provider matches
    model_status: ModelStatus | None    # the lowest status among `models` (D2); null for official products
    shown: bool                         # true for every record in this pass
    issued_ms: int
    start_ms: int | None
    end_ms: int | None
    recorded_ms: int
    app_version: str
    app_commit: str | None
    settings_hash: str | None
    link: str | None                    # official products: the issuer's page
    files: list[LedgerFile]
    status: LedgerRecordStatus
    metrics_version: int                # 1


class LedgerListResponse(ContractModel):
    records: list[LedgerRecord]
    total: int
    next_cursor: str | None
    served_ms: int


ScoreState = Literal["not_yet_tested", "too_few", "truth_not_in", "scored"]
ModelCardKind = Literal["fire_model", "weather_model"]


class ScorecardBacktestRow(ContractModel):
    region_id: str
    region_name: str
    status: AccuracyStatus
    in_sample: bool | None
    n_fires: int
    n_leads: int | None
    growth_sorensen: float | None
    growth_ratio_median: float | None


class ScorecardBacktest(ContractModel):
    model: str
    metric: str
    leads_h: list[int]
    weather: str
    min_fires: int
    min_leads: int
    generated_ms: int
    regions: list[ScorecardBacktestRow]


class ScorecardCount(ContractModel):
    hazard: LedgerHazard
    product: LedgerProduct
    kind: LedgerKind
    model_id: str | None                # not unique: a fire row's runs in testing (RRFS anchor) have their own row
    label: str                          # unique within a block
    issuer: str
    model_status: ModelStatus | None
    forecasts: int
    events: int
    scored: int
    first_ms: int | None
    last_ms: int | None
    state: ScoreState


class PromotionEntry(ContractModel):
    at_ms: int
    model_id: str
    from_status: ModelStatus | None
    to_status: ModelStatus
    app_version: str
    reason: str


class ModelCard(ContractModel):
    id: str
    title: str
    kind: ModelCardKind
    maker: str
    status: ModelStatus
    what: str
    inputs: list[str]
    tested_on: str
    known_limits: list[str]
    licence: str
    credit: str
    terms_url: str
    last_tested: str | None
    history: list[PromotionEntry]


class LedgerTotals(ContractModel):
    records: int
    bytes: int
    cap_bytes: int
    oldest_ms: int | None
    newest_ms: int | None
    warn: bool                          # bytes >= 80 % of cap_bytes (D7)


class Scorecard(ContractModel):
    generated_ms: int
    metrics_version: int
    enabled: bool                       # FIRE3D_LEDGER
    min_events: int                     # 2
    min_forecasts: int                  # 16
    backtest: ScorecardBacktest
    live: list[ScorecardCount]          # model output, mode "live" records only (D15), never synthetic test data
    official: list[ScorecardCount]      # official products, mode "live" only; never averaged with model output
    historical_runs: int                # fire runs of mode "historical" (back-tests made in the app), counted apart
    models: list[ModelCard]             # allowed models only (D1)
    ledger: LedgerTotals


# ----------------------------------------------------------------------------------------------------------------
# Helpers
# ----------------------------------------------------------------------------------------------------------------
M = TypeVar("M", bound=BaseModel)


class ContractError(ValueError):
    """Raised by :func:`validate_strict` with the list of problems."""

    def __init__(self, model: str, problems: list[str]):
        self.model = model
        self.problems = problems
        more = f" (+{len(problems) - 12} more)" if len(problems) > 12 else ""
        super().__init__(f"{model}: " + "; ".join(problems[:12]) + more)


def _extra_paths(obj: Any, path: str) -> Iterator[str]:
    if isinstance(obj, BaseModel):
        for k in (obj.model_extra or {}):
            yield f"{path}.{k}" if path else k
        for name in type(obj).model_fields:
            yield from _extra_paths(getattr(obj, name), f"{path}.{name}" if path else name)
    elif isinstance(obj, (list, tuple)):
        for i, v in enumerate(obj):
            if isinstance(v, (BaseModel, list, tuple, dict)):
                yield from _extra_paths(v, f"{path}[{i}]")
    elif isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, (BaseModel, list, tuple, dict)):
                yield from _extra_paths(v, f"{path}.{k}")


def contract_problems(model_cls: type[BaseModel], data: Any) -> list[str]:
    """Strictly check ``data`` (a dict, JSON bytes/str or model) against ``model_cls``: JSON-strict types (no
    numeric strings, no fractional ints) plus unknown keys anywhere. Returns problems; empty means valid."""
    if isinstance(data, BaseModel):
        data = dump(data)
    raw = data if isinstance(data, (bytes, str)) else orjson.dumps(data, option=orjson.OPT_SERIALIZE_NUMPY)
    try:
        obj = model_cls.model_validate_json(raw, strict=True)
    except ValidationError as e:
        return [f"{'.'.join(str(p) for p in err['loc']) or '<root>'}: {err['msg']}" for err in e.errors()]
    return [f"{p}: unexpected field" for p in _extra_paths(obj, "")]


def validate_strict(model_cls: type[M], data: Any) -> M:
    """Validate like :func:`contract_problems` and return the model, or raise :class:`ContractError`."""
    problems = contract_problems(model_cls, data)
    if problems:
        raise ContractError(model_cls.__name__, problems)
    return model_cls.model_validate_json(data if isinstance(data, (bytes, str)) else orjson.dumps(dump(data) if isinstance(data, BaseModel) else data, option=orjson.OPT_SERIALIZE_NUMPY))


def dump(model: BaseModel) -> dict:
    """JSON-safe dict of a contract model (``x?`` fields omitted when None)."""
    return model.model_dump(mode="json")
