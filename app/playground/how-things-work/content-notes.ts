// Checked against (read with web_fetch while writing the content):
// - HyperPhysics, "The Astronomical Telescope" (hyperphysics.gsu.edu/hbase/geoopt/teles.html): two positive lenses,
//   tube length = objective focal length + eyepiece focal length, angular magnification = fo / fe, inverted image.
//   The telescope scene draws the lenses 4.0 and 0.8 units apart from the focus, and the test checks fo / fe by hand.
// - HyperPhysics, "Refrigerator" (hyperphysics.gsu.edu/hbase/thermo/refrig.html): work is done on a refrigerant that
//   evaporates in the cold region and condenses in the hot region; air conditioners and heat pumps work the same way;
//   the back of a fridge is warmer than the room.
// - HyperPhysics, "Microwave Ovens" (hyperphysics.gsu.edu/hbase/Waves/mwoven.html): a magnetron makes 2,450 MHz waves,
//   the main heating is of the water in the food, the waves reach about 1.4 cm into water, and the metal screen of the
//   door keeps them in. HyperPhysics adds that the exact mechanism is more subtle than "molecules rotate"; the
//   chapter uses the common dielectric-heating picture and says "twisted back and forth".
// Not reachable when this was written (HTTP 404): energy.gov and gps.gov pages. These numbers are standard textbook
// values and were NOT confirmed from a fetched page, so check them before relying on them:
// - signal delay from a GPS satellite is about 0.07 s (altitude about 20,200 km, light speed 299,792 km/s);
//   a 1 microsecond clock error is about 300 m.
// - an old incandescent bulb turns most of its energy into heat; a 60 W bulb is about as bright as a 10 W LED.
// - Wi-Fi uses the 2.4 GHz and 5 GHz bands; channels 1, 6 and 11 do not overlap in the 2.4 GHz band.
// - phone speech is sampled 8,000 times per second; the chapter says "thousands of times".
export const CHECKED_AGAINST = ["HyperPhysics: astronomical telescope", "HyperPhysics: refrigerator", "HyperPhysics: microwave ovens"] as const;
