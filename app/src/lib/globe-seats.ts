/* Seats and the people who sit at them, shaped for the globe. */
import { listPeople, listSeats } from './db';
import type { GlobeSeat } from '../scripts/globe/geo';

export async function loadGlobeSeats(): Promise<GlobeSeat[]> {
  const [seats, people] = await Promise.all([listSeats(), listPeople()]);
  return seats.map((s) => ({
    id: s.id, name: s.name, lon: s.lon, lat: s.lat, tz: s.tz, angle: s.angle, turnOrder: s.turnOrder,
    people: people.filter((p) => p.active && p.seatId === s.id).map((p) => p.name),
  }));
}
