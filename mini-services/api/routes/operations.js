// Operations routes — transport workspace
import { Router } from "express";
import { all, get, run, ok, fail, requireAuth, audit, int } from "../lib/db.js";
const r = Router();

r.get("/api/operations/overview", requireAuth(), (req, res) => {
  const trips = all(`SELECT t.*, r.name route, r.code FROM bus_trips t JOIN bus_routes r ON r.id=t.route_id ORDER BY t.id`);
  res.json(ok({
    kpis: {
      routes: get("SELECT COUNT(*) c FROM bus_routes").c,
      liveTrips: trips.filter(t => t.status === "En route").length,
      onTimeRate: trips.length ? Math.round(trips.filter(t => t.on_time).length / trips.length * 1000) / 10 : 100,
      studentsOnTransport: get("SELECT COUNT(*) c FROM students WHERE transport_route_id IS NOT NULL AND status='Active'").c,
    },
    trips,
    routes: all(`SELECT r.*, (SELECT COUNT(*) FROM bus_stops s WHERE s.route_id=r.id) stops,
      (SELECT COUNT(*) FROM students st WHERE st.transport_route_id=r.id AND st.status='Active') students
      FROM bus_routes r ORDER BY r.code`),
  }));
});

r.get("/api/operations/routes/:id/stops", requireAuth(), (req, res) => {
  res.json(ok({ stops: all("SELECT * FROM bus_stops WHERE route_id=? ORDER BY sequence", [req.params.id]) }));
});

// Transport allocation data (routes + stops + ridership) — consumed by the student
// Transport dialog's route dropdown and the transport workspace panels.
r.get("/api/operations/transport", requireAuth(), (req, res) => {
  const routes = all(`SELECT r.*, (SELECT COUNT(*) FROM bus_stops s WHERE s.route_id=r.id) stops,
    (SELECT COUNT(*) FROM students st WHERE st.transport_route_id=r.id AND st.status='Active') students
    FROM bus_routes r ORDER BY r.code`);
  const stops = all(`SELECT s.*, r.code route_code, r.name route_name FROM bus_stops s
    JOIN bus_routes r ON r.id=s.route_id ORDER BY r.code, s.sequence`);
  res.json(ok({
    routes,
    stops,
    students_on_transport: get("SELECT COUNT(*) c FROM students WHERE transport_route_id IS NOT NULL AND status='Active'").c,
  }));
});

export default r;
