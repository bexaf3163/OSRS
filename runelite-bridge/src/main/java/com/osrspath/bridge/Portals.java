package com.osrspath.bridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import lombok.Value;
import lombok.extern.slf4j.Slf4j;
import net.runelite.api.coords.WorldPoint;

/**
 * The ways between the surface, the separate areas and the dungeons (src/data/generated/portals.json, built from the Shortest Path plugin's transport table).
 * A target in another layer than the player used to give only "Target is underground - find the way down" (The Corsair Curse, 2026-10-17): the cave
 * of Chief Tess is entered by a hole on the beach, nowhere near the cave's own coordinates. Now the arrow points at the way in or out.
 *
 * PortalsTest checks it on the real file.
 */
@Slf4j
final class Portals
{
	/** How far from a way's inside end a target, or a player on the way out, may be and still be "this way's area": separate areas lie closer together than dungeons. */
	static final int AREA_REACH = 64;
	static final int DUNGEON_REACH = 120;
	/** A way this close to the target is its own: a quest line does not replace it. */
	static final int OWN_WAY = 15;
	/** The words of a quest line that names an entrance. */
	private static final java.util.regex.Pattern ENTRANCE = java.util.regex.Pattern.compile("\\b(enter|climb down|go down|descend|dig on|trapdoor|dungeon)\\b",
		java.util.regex.Pattern.CASE_INSENSITIVE);
	/** How far from the target a staircase or ladder may come out and still be the way up to its floor: the same building. */
	static final int FLOOR_REACH = 20;
	/** How far from the player a way down may be: the building the player is in. */
	static final int FLOOR_NEAR = 40;

	@Value
	static class Portal
	{
		int x;
		int y;
		int plane;
		int toX;
		int toY;
		int toPlane;
		/** The object (ladder, hole); 0 when the table names none. */
		int id;
		/** The game's menu words: "Climb-down Ladder", "Enter Hole". */
		String action;
		/** A requirement as the table says it; empty when none. */
		String req;

		/** "Way down: Enter Hole" — what the HUD shows. */
		String label()
		{
			int from = Navigation.layer(y);
			int to = Navigation.layer(toY);
			String way = from == to ? (toPlane > plane ? "Way up" : toPlane < plane ? "Way down" : "Next")
				: from == 0 && to == 2 ? "Way down" : from == 2 && to == 0 ? "Way up" : from == 0 ? "Way in" : to == 0 ? "Way out" : "Way through";
			return action == null || action.isEmpty() ? way : way + ": " + action;
		}

		/** The object of the way: its number nearby, or its name on the spot, because the game gives stairs new numbers. */
		boolean isObject(int objectId, String name, int ox, int oy, int oplane, boolean instance)
		{
			int d = Math.max(Math.abs(ox - x), Math.abs(oy - y));
			return (id > 0 && id == objectId && (instance || d <= 5)) || (d <= 2 && oplane == plane && isCalled(name));
		}

		/** "Climb-down Ladder", "Travel Waydar": whether the words after the action are this name. */
		boolean isCalled(String name)
		{
			int space = action == null ? -1 : action.indexOf(' ');
			return name != null && space > 0 && ActiveTarget.nameKey(name).equals(ActiveTarget.nameKey(action.substring(space + 1)));
		}
	}

	private static volatile List<Portal> loaded;
	private static volatile List<Portal> loadedFloors;

	private Portals()
	{
	}

	/** The caves by 16 by 16 squares (`waysIn` and `rooms` in portals.json): the hole that leads there by the shortest walk, and the ways out of the room. */
	private static final class Caves
	{
		private final Map<Integer, int[]> holes = new HashMap<>();
		private final Map<Integer, List<Portal>> exits = new HashMap<>();
		/** "x,y,plane" of a place upstairs: every flight on the way into its room. */
		private final Map<String, List<Portal>> stairs = new HashMap<>();

		private Caves(List<Portal> ways, List<Portal> floors)
		{
			InputStream in = Portals.class.getResourceAsStream("portals.json");
			if (in == null)
			{
				return;
			}
			try (InputStreamReader r = new InputStreamReader(in, StandardCharsets.UTF_8))
			{
				JsonObject root = new JsonParser().parse(r).getAsJsonObject();
				for (Map.Entry<String, JsonElement> e : root.getAsJsonObject("waysIn").entrySet())
				{
					String[] at = e.getKey().split(",");
					JsonArray squares = e.getValue().getAsJsonArray();
					// Square, steps, square, steps.
					for (int i = 0; i < squares.size(); i += 2)
					{
						holes.put(squares.get(i).getAsInt(), new int[]{Integer.parseInt(at[0]), Integer.parseInt(at[1])});
					}
				}
				for (JsonElement e : root.getAsJsonArray("rooms"))
				{
					List<Portal> out = new ArrayList<>();
					e.getAsJsonArray().get(0).getAsJsonArray().forEach(row -> out.add(ways.get(row.getAsInt())));
					e.getAsJsonArray().get(1).getAsJsonArray().forEach(square -> exits.put(square.getAsInt(), out));
				}
				for (Map.Entry<String, JsonElement> e : root.getAsJsonObject("stairs").entrySet())
				{
					List<Portal> up = new ArrayList<>();
					e.getValue().getAsJsonArray().forEach(row -> up.add(floors.get(row.getAsInt())));
					stairs.put(e.getKey(), up);
				}
			}
			catch (Exception ex)
			{
				log.warn("caves not read: {}", ex.toString());
			}
		}
	}

	private static volatile Caves loadedCaves;

	private static Caves caves()
	{
		Caves c = loadedCaves;
		if (c == null)
		{
			c = new Caves(all(), floors());
			loadedCaves = c;
		}
		return c;
	}

	private static int square(int x, int y)
	{
		return (x >> 4) * 1024 + (y >> 4);
	}

	/** The ways out of the player's cave; into the Wilderness only for a target there or without another way. */
	private static List<Portal> exits(int px, int py, int tx, int ty)
	{
		List<Portal> own = caves().exits.getOrDefault(square(px, py), Collections.emptyList());
		List<Portal> safe = new ArrayList<>(own);
		safe.removeIf(p -> inWilderness(p.getToX(), p.getToY()));
		return safe.isEmpty() || inWilderness(tx, ty) ? own : safe;
	}

	private static boolean inWilderness(int x, int y)
	{
		return x >= 2944 && x < 3392 && y >= 3520 && y < 3968;
	}

	/** How far a way in may be from the open tile beside it. */
	private static final int MOUTH = 3;

	/** The way down beside a tile above ground; null for none. */
	static Portal mouth(int x, int y)
	{
		return all().stream().filter(p -> Navigation.layer(p.getY()) == 0 && Navigation.layer(p.getToY()) != 0 && Math.max(Math.abs(p.getX() - x), Math.abs(p.getY() - y)) <= MOUTH)
			.min(java.util.Comparator.comparingDouble(p -> Math.hypot(p.getX() - x, p.getY() - y))).orElse(null);
	}

	/** The hole above ground whose cave leads to the target; null where no walk is known. */
	private static Portal hole(List<Portal> portals, int tx, int ty)
	{
		int[] at = caves().holes.get(square(tx, ty));
		for (Portal p : at == null ? Collections.<Portal>emptyList() : portals)
		{
			if (p.getX() == at[0] && p.getY() == at[1] && Navigation.layer(p.getToY()) != 0)
			{
				return p;
			}
		}
		return null;
	}

	static List<Portal> all()
	{
		List<Portal> l = loaded;
		if (l == null)
		{
			l = parse(Portals.class.getResourceAsStream("portals.json"), "portals");
			loaded = l;
		}
		return l;
	}

	/** How near a step's two tiles must be to a way's two ends to be a walk through it. */
	static final int THROUGH_NEAR = 6;

	/** Whether a long step went through a known way (a cave entrance, a ladder, a hole) in either direction, not by a teleport. */
	static boolean through(int x1, int y1, int x2, int y2)
	{
		for (Portal p : all())
		{
			if ((near(p.getX(), p.getY(), x1, y1) && near(p.getToX(), p.getToY(), x2, y2)) || (near(p.getToX(), p.getToY(), x1, y1) && near(p.getX(), p.getY(), x2, y2)))
			{
				return true;
			}
		}
		return false;
	}

	private static boolean near(int ax, int ay, int bx, int by)
	{
		return Math.abs(ax - bx) <= THROUGH_NEAR && Math.abs(ay - by) <= THROUGH_NEAR;
	}

	/** Staircases and ladders within a layer (another floor). */
	static List<Portal> floors()
	{
		List<Portal> l = loadedFloors;
		if (l == null)
		{
			l = parse(Portals.class.getResourceAsStream("portals.json"), "floors");
			loadedFloors = l;
		}
		return l;
	}

	static List<Portal> parse(InputStream in)
	{
		return parse(in, "portals");
	}

	static List<Portal> parse(InputStream in, String key)
	{
		List<Portal> out = new ArrayList<>();
		if (in == null)
		{
			return out;
		}
		try (InputStreamReader r = new InputStreamReader(in, StandardCharsets.UTF_8))
		{
			JsonObject root = new JsonParser().parse(r).getAsJsonObject();
			if (!root.has(key))
			{
				return out;
			}
			for (JsonElement e : root.getAsJsonArray(key))
			{
				JsonArray a = e.getAsJsonArray();
				out.add(new Portal(a.get(0).getAsInt(), a.get(1).getAsInt(), a.get(2).getAsInt(), a.get(3).getAsInt(), a.get(4).getAsInt(),
					a.get(5).getAsInt(), a.get(6).getAsInt(), a.get(7).getAsString(), a.get(8).getAsString()));
			}
		}
		catch (Exception ex)
		{
			// No ways is the old behaviour ("find the way down"), never a broken plugin.
			log.warn("portals.json not read: {}", ex.toString());
			return Collections.emptyList();
		}
		return out;
	}

	/**
	 * The way to take from the player's tile toward a target in another layer, or null (same layer, or nothing fits). Into an area: the way whose
	 * far end is nearest the target. Out of one: a way near the player whose far end is nearest the target. A way with a requirement only when no free
	 * one fits. Without one, two ways in a row (the Motherlode Mine opens from the Dwarven Mine): in, the way to the door of the target's area. Out, or
	 * between two caves, the player's nearest way.
	 */
	static Portal pick(List<Portal> portals, int px, int py, int tx, int ty)
	{
		Portal straight = pickDirect(portals, px, py, tx, ty);
		int from = Navigation.layer(py);
		int to = Navigation.layer(ty);
		if (straight != null || from == to)
		{
			return straight;
		}
		Portal best = null;
		double bestFar = from == 0 ? reach(to) : reach(from);
		for (Portal p : portals)
		{
			boolean fits = from == 0 ? Navigation.layer(p.getToY()) == to && Navigation.layer(p.getY()) != to
				: Navigation.layer(p.getY()) == from && Navigation.layer(p.getToY()) != from;
			double far = from == 0 ? Math.hypot(p.getToX() - tx, p.getToY() - ty) : Math.hypot(p.getX() - px, p.getY() - py);
			if (fits && (far < bestFar || (best == null && far == bestFar)))
			{
				best = p;
				bestFar = far;
			}
		}
		if (best == null || from != 0)
		{
			return best;
		}
		Portal first = pickDirect(portals, px, py, best.getX(), best.getY());
		// A cave 100 tiles off is another cave: the Gnome Stronghold's stood in for the Underground Pass.
		return first != null && Math.hypot(first.getToX() - best.getX(), first.getToY() - best.getY()) <= AREA_REACH ? first : null;
	}

	/** Out of an area without a known way: the tile where the player came in (a ladder, a cave mouth, a fairy ring); null when that is unknown or far. */
	static Portal back(int[] cameIn, int px, int py, int tx, int ty, int tplane)
	{
		int from = Navigation.layer(py);
		return cameIn == null || from == 0 || from == Navigation.layer(ty) || Navigation.layer(cameIn[1]) != from
			|| Math.hypot(cameIn[0] - px, cameIn[1] - py) > reach(from) ? null : new Portal(cameIn[0], cameIn[1], cameIn[2], tx, ty, tplane, 0, "Where you came in", "");
	}

	/** Whether the player has come to another place since the last tick: another layer, or a jump no run makes. Unknown at login. */
	static boolean arrived(int[] before, int x, int y)
	{
		return before != null && (Navigation.layer(before[1]) != Navigation.layer(y) || Math.hypot(before[0] - x, before[1] - y) > AREA_REACH);
	}

	private static int reach(int layer)
	{
		return layer == 1 ? AREA_REACH : DUNGEON_REACH;
	}

	private static Portal pickDirect(List<Portal> portals, int px, int py, int tx, int ty)
	{
		int from = Navigation.layer(py);
		int to = Navigation.layer(ty);
		if (from == to)
		{
			return null;
		}
		for (boolean withReq : new boolean[] {false, true})
		{
			Portal best = null;
			double bestScore = Double.MAX_VALUE;
			for (Portal p : portals)
			{
				if (Navigation.layer(p.getY()) != from || Navigation.layer(p.getToY()) != to || p.getReq().isEmpty() == withReq)
				{
					continue;
				}
				double score;
				if (to != 0)
				{
					double d = Math.hypot(p.getToX() - tx, p.getToY() - ty);
					if (d > reach(to))
					{
						continue;
					}
					score = d + Math.hypot(p.getX() - px, p.getY() - py) / 1000;
				}
				else
				{
					double near = Math.hypot(p.getX() - px, p.getY() - py);
					if (near > reach(from))
					{
						continue;
					}
					score = Math.hypot(p.getToX() - tx, p.getToY() - ty) + near / 10;
				}
				if (score < bestScore)
				{
					best = p;
					bestScore = score;
				}
			}
			if (best != null)
			{
				return best;
			}
		}
		return null;
	}

	/** The tile above ground where the player's cave starts; the player's own tile on the surface. */
	static int[] above(int px, int py)
	{
		int layer = Navigation.layer(py);
		Portal in = layer == 0 ? null : hole(all(), px, py);
		return in != null ? new int[] {in.getX(), in.getY()} : new int[] {px, layer == 2 ? py - 6400 : py};
	}

	/** From one cave to another: the way out toward the hole of the target's cave; null when they share the hole. */
	static Portal wayOut(int px, int py, int tx, int ty)
	{
		Portal in = hole(all(), tx, ty);
		Portal own = hole(all(), px, py);
		return in == null || in.equals(own) ? null : pick(px, py, in.getX(), in.getY());
	}

	static Portal pick(int px, int py, int tx, int ty)
	{
		if (Navigation.layer(py) == 0)
		{
			Portal hole = Navigation.layer(ty) == 0 ? null : hole(all(), tx, ty);
			return hole != null ? hole : pick(all(), px, py, tx, ty);
		}
		// Another cave's ladder can be nearer than the player's own: the bank basement beside the Varrock Sewers.
		List<Portal> own = Navigation.layer(py) == Navigation.layer(ty) ? Collections.emptyList() : exits(px, py, tx, ty);
		Portal out = pick(own.isEmpty() ? all() : own, px, py, tx, ty);
		return out != null || own.isEmpty() ? out
			: Collections.min(own, java.util.Comparator.comparingDouble(p -> Math.hypot(p.getX() - px, p.getY() - py)));
	}

	/**
	 * The way in for a quest: the known one when it comes out beside the target, else the quest's last surface line when it names an entrance or no way
	 * is known (Mourning's End Part II's temple got a staircase in Varrock, 2026-12-22). null when there is neither.
	 */
	static Portal entrance(List<TargetStages.StageStep> stages, int stage, int cursor, int tx, int ty, int tplane, Portal known)
	{
		if (known != null && Math.hypot(known.getToX() - tx, known.getToY() - ty) <= OWN_WAY)
		{
			return known;
		}
		for (int s = stage; s >= 0; s--)
		{
			List<TargetStages.StageLine> lines = stages.get(s).getSteps();
			for (int i = lines == null ? -1 : s < stage ? lines.size() - 1 : Math.min(cursor, lines.size()) - 1; i >= 0; i--)
			{
				TargetStages.StageLine l = lines.get(i);
				if (l.hasPoint() && Navigation.layer(l.getY()) == 0)
				{
					return known != null && !ENTRANCE.matcher(l.getT()).find() ? known : new Portal(l.getX(), l.getY(), l.getPlane(), tx, ty, tplane, 0, "", "");
				}
			}
		}
		return known;
	}

	/**
	 * The staircase or ladder toward a target on another floor of the same layer (Arsen in the central hut, a floor up), or null. Only the first flight.
	 * Up: the one that comes out nearest the target (its building). Down: the one nearest the player (out of the player's building).
	 */
	static Portal pickFloor(List<Portal> floors, int px, int py, int pplane, int tx, int ty, int tplane)
	{
		if (Navigation.layer(py) != Navigation.layer(ty) || pplane == tplane)
		{
			return null;
		}
		boolean up = tplane > pplane;
		for (boolean withReq : new boolean[] {false, true})
		{
			Portal best = null;
			double bestScore = Double.MAX_VALUE;
			for (Portal p : floors)
			{
				if (p.getReq().isEmpty() == withReq || p.getPlane() != pplane || (p.getToPlane() > p.getPlane()) != up)
				{
					continue;
				}
				double toTarget = Math.hypot(p.getToX() - tx, p.getToY() - ty);
				double toPlayer = Math.hypot(p.getX() - px, p.getY() - py);
				if (up ? toTarget > FLOOR_REACH : toPlayer > FLOOR_NEAR)
				{
					continue;
				}
				double score = up ? toTarget + toPlayer / 10 : toPlayer + toTarget / 100;
				if (score < bestScore)
				{
					best = p;
					bestScore = score;
				}
			}
			if (best != null)
			{
				return best;
			}
		}
		return null;
	}

	static Portal pickFloor(int px, int py, int pplane, int tx, int ty, int tplane)
	{
		// The nearest staircase can end in another room: Merlin's in Camelot is not the one beside him.
		Portal own = pplane >= tplane ? null : caves().stairs.getOrDefault(tx + "," + ty + "," + tplane, Collections.emptyList()).stream()
			.filter(p -> p.getPlane() == pplane)
			.min(java.util.Comparator.comparing((Portal p) -> !p.getReq().isEmpty()).thenComparing(p -> Math.hypot(p.getX() - px, p.getY() - py)))
			.orElse(null);
		return own != null ? own : pickFloor(floors(), px, py, pplane, tx, ty, tplane);
	}

	/** The same for the player, who goes down where they came up: the nearest staircase can be behind a wall. */
	static Portal pickFloor(int[] cameUp, WorldPoint at, WorldPoint to)
	{
		boolean back = cameUp != null && cameUp[2] == at.getPlane() && to.getPlane() < at.getPlane() && Math.hypot(cameUp[0] - at.getX(), cameUp[1] - at.getY()) <= FLOOR_NEAR;
		return pickFloor(back ? cameUp[0] : at.getX(), back ? cameUp[1] : at.getY(), at.getPlane(), to.getX(), to.getY(), to.getPlane());
	}
}
