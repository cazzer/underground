# 96 St · Second Avenue Subway

[North-facing view](north.png) · [Rotated view](rotated.png)

Blueprint, 1280 × 850, distance 343 m, static feed
`20261028-fall-2026-pick-with-long-term-supplements`. Select Q05,
zoom three wheel steps and right-drag to rotate. Live trains were off.

## Source checks

- The [FTA November 2015 PMOC report](https://www.transit.dot.gov/sites/fta.dot.gov/files/docs/foia/64921/pmoc-report-secondavesubway-november-2015.pdf)
  lists Entrances 1–3 under contract C-26010. Its southwest and northeast 94 St sites
  and west 95–96 St site agree with today's four MTA street points when the
  street elevator is counted separately. [Technical Memorandum 9, introduction](https://www.transit.dot.gov/sites/fta.dot.gov/files/docs/TechMemo9_2011Oct.pdf#page=1)
  concerns the 97 St ancillary facility. It supplies no passenger landing dimensions here.
- [AIA New York’s project description](https://www.aiany.org/architecture/featured-projects/view/second-avenue-subway-stations/)
  describes column-free stations and clear sightlines across Phase 1. The photos
  provide station-specific evidence for the open mezzanine.
- The [94 St east canopy](https://commons.wikimedia.org/wiki/File:94th_St_2d_Av_east_canopy_jeh.jpg),
  [Entrance 3](https://commons.wikimedia.org/wiki/File:Entrance_3_@_96_St_2d_Av_jeh.jpg)
  and [street elevator](https://commons.wikimedia.org/wiki/File:96_Street_elevator_vc.jpg)
  corroborate distinct street openings. The [Exits table](https://en.wikipedia.org/wiki/96th_Street_station_(Second_Avenue_Subway)#Exits)
  places stairs at both southwest entrances. ES247 identifies the 94 St easement.
- An [opening-day photo](https://commons.wikimedia.org/wiki/File:96th_Street_SAS_stairs_and_escalator_2017-01-01.jpg)
  and [2025 platform photo](https://commons.wikimedia.org/wiki/File:96th_Street_station_platform_and_stairs,_October_2025.jpg)
  show adjacent stairs and escalator. The [concourse view](https://commons.wikimedia.org/wiki/File:96th_Street_station_concourse_and_platform,_October_2025.jpg)
  shows paths flanking an opening above the island. The [north platform stair](https://commons.wikimedia.org/wiki/File:North_platform_stair_96_Q_jeh.jpg)
  confirms access at that end. No photographs are bundled.
- Platform way 907191896 v4 and catalog track ways 813742009 and 817371316
  set the horizontal frame. The dated equipment pin used for rises is
  `data/stations/catalog/equipment.json` (2026-11-21, station 475).
  The separate station fetch retains serving text and IDs, omitting rise fields.

## Limits

The 8.52 m and 5.14 m drops are rounded medians of measured escalator rises.
Street rises span 8.220–9.687 m. ES202's imperial value conflicts with its
5.137 m metric value. Both elevators lack rises. A common street elevation,
flat mezzanine and cumulative 13.66 m platform depth are approximations.
No surveyed section confirms the final profile or design changes during construction.

Both street stair runs, the number and positions of island stairs, every escalator
landing and the mezzanine opening dimensions need as-built confirmation.
EL247 is centered on the island since its equipment point falls outside.
EL248 follows the entrance pin on the west side of Second Ave. Its inventory
point is about 29 m north. Neither shaft landing was surveyed. Shared street
pins make banks converge. Gate positions and intermediate landings are omitted.

## Terminal approach

Both stops have interior paths to all four street points. The raw GTFS
approach ends near the island midpoint, about 104 m short of the street
marker. For the 12 current N, Q and R patterns that serve Q05, the drawn
line follows the ordinary offset to 200 m before that endpoint, then
joins the near end of its OSM rail and follows it across the platform.
Both directions now receive a packed depth anchor.

The street marker and walking coordinates stay unchanged. Train and ride
projections use the island center, about 3 m along the rail from the GTFS
endpoint, so the full 183 m train fits on the 186 m platform.
The station test checks stopped trains and both ends of each platform span
against the model. The screenshots show static tracks with live trains off.
