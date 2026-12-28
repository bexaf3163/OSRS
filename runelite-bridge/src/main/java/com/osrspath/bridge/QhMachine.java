package com.osrspath.bridge;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Map;
import lombok.Value;

/**
 * The quest state machine: the conditions by which Quest Helper chooses the current stage step. The data (src/data/generated/questMachines.json)
 * is built from its sources; here it is executed the same way: conditions are checked in turn, the first fulfilled one picks the step, otherwise
 * the default step; the "latches" Conditions(true, ...) remember that a condition was fulfilled at least once.
 *
 * A condition gives one of three answers: yes, no, "unknown" (null), when it involves something the plugin cannot see (Quest Helper's settings,
 * an item on the ground). If an "unknown" comes before a fulfilled condition, the machine does not decide: the old logic decides the step.
 *
 * Pure logic: the game is read through {@link Facts}, so everything is tested without a client.
 */
final class QhMachine
{
	/** What the plugin knows about the game. null in an answer means "unknown". */
	interface Facts
	{
		/** How many items with these IDs: onlyWorn is worn only; otherwise bag and worn; bank adds the bank. */
		int items(int[] ids, boolean onlyWorn, boolean bank);

		/** The player's tile {x, y, plane} or null if there is no player. */
		int[] position();

		int varbit(int id);

		int varp(int id);

		/** Messages since observation began: type (GAMEMESSAGE, ENGINE, SPAM, MESBOX, DIALOG), text. */
		List<Event> events();

		/** Widget texts (the widget itself first, then its children) or null if it is not on screen. */
		List<String> widget(int group, int child, boolean children);

		/** The model (m) or sprite (s) a widget shows, 0 for any other question; null when the widget is not there. */
		Integer look(char what, int[] id);

		/** The player's weight (kg), free places in the bag (free) or prayer points (pray). */
		int self(String what);

		/** Whether an NPC with this ID is in the scene (and in the zone if {x1,y1,x2,y2,plane1,plane2} is given). null means unknown. */
		Boolean npc(int id, int[] zone);

		Boolean object(int[] ids, int[] zone);

		/** Whether an item with one of these IDs lies on the floor in the zone. */
		Boolean ground(int[] ids, int[] zone);

		/** Whether the game's hint arrow points at an NPC with one of these IDs. */
		Boolean hintNpc(int[] ids);

		int skill(String name);

		/** The quest state by the Quest Helper name (PIRATES_TREASURE): "FINISHED", "IN_PROGRESS", "NOT_STARTED"; null means unknown. */
		String quest(String name);
	}

	@Value
	static class Event
	{
		String type;
		String text;
	}

	/** What the machine picked. leaf is a Quest Helper step; path is the names of nested conditional steps and the leaf itself (from outer to inner). */
	@Value
	static class Verdict
	{
		static final Verdict UNDECIDED = new Verdict(null, Collections.<String>emptyList(), false, true);

		String leaf;
		List<String> path;
		/** The pick was made by a fulfilled condition, not by the "by default" step. */
		boolean strong;
		/** An "unknown" came before a fulfilled condition: the machine does not decide. */
		boolean undecided;
	}

	/** What the character did for good in a quest although no variable tells it (keep: "You put a cabbage into the cauldron."). */
	interface Memory
	{
		boolean has(String key);

		void put(String key);
	}

	/** Condition latches: the state lives until the player changes the quest or leaves the game. */
	static final class Session
	{
		private final IdentityHashMap<Object, Boolean> latched = new IdentityHashMap<>();
		/** The answers of the memory, so that it is asked once. */
		private final Map<String, Boolean> kept = new HashMap<>();
		private final Memory memory;

		Session()
		{
			this(null);
		}

		Session(Memory memory)
		{
			this.memory = memory;
		}

		private boolean kept(String key)
		{
			return kept.computeIfAbsent(key, k -> memory != null && memory.has(k));
		}

		private void keep(String key)
		{
			kept.put(key, Boolean.TRUE);
			if (memory != null)
			{
				memory.put(key);
			}
		}

		void reset()
		{
			latched.clear();
			kept.clear();
		}
	}

	private final JsonObject stages;
	private final JsonObject nodes;
	private final JsonObject reqs;
	private final Map<String, List<String>> alias = new HashMap<>();
	/**
	 * For a leaf: the leaves next to it in the same list of conditions, the previous ones first. A "go up / go down / climb" step has no line of
	 * its own: Quest Helper lists it right after the step it leads to, so that step's line is the one to show. Used only when nothing else maps.
	 */
	private final Map<String, List<String>> neighbours = new HashMap<>();
	/** The names of steps that only move the player: the ones that may borrow a neighbour's line. */
	private static final java.util.regex.Pattern MOVEMENT = java.util.regex.Pattern.compile("^(go|climb|enter|leave|walk|exit|cross|swim|sail|board|descend|ascend)[A-Z0-9]");

	QhMachine(JsonObject quest)
	{
		stages = quest.has("stages") ? quest.getAsJsonObject("stages") : new JsonObject();
		nodes = quest.has("nodes") ? quest.getAsJsonObject("nodes") : new JsonObject();
		reqs = quest.has("reqs") ? quest.getAsJsonObject("reqs") : new JsonObject();
		if (quest.has("alias"))
		{
			for (Map.Entry<String, JsonElement> e : quest.getAsJsonObject("alias").entrySet())
			{
				List<String> parents = new ArrayList<>();
				for (JsonElement p : e.getValue().getAsJsonArray())
				{
					parents.add(p.getAsString());
				}
				alias.put(e.getKey(), parents);
			}
		}
		IdentityHashMap<Object, Boolean> seen = new IdentityHashMap<>();
		for (Map.Entry<String, JsonElement> e : stages.entrySet())
		{
			collectNeighbours(e.getValue(), seen);
		}
		for (Map.Entry<String, JsonElement> e : nodes.entrySet())
		{
			collectNeighbours(e.getValue(), seen);
		}
	}

	private void collectNeighbours(JsonElement ref, IdentityHashMap<Object, Boolean> seen)
	{
		JsonObject n = node(ref);
		if (seen.put(n, Boolean.TRUE) != null)
		{
			return;
		}
		List<JsonObject> kids = new ArrayList<>();
		if (n.has("c"))
		{
			for (JsonElement entry : n.getAsJsonArray("c"))
			{
				JsonArray pair = entry.getAsJsonArray();
				if (pair.size() > 1)
				{
					kids.add(node(pair.get(1)));
				}
			}
		}
		if (n.has("d"))
		{
			kids.add(node(n.get("d")));
		}
		List<String> leaves = new ArrayList<>();
		for (JsonObject k : kids)
		{
			leaves.add(k.has("s") ? k.get("s").getAsString() : null);
		}
		for (int i = 0; i < leaves.size(); i++)
		{
			String leaf = leaves.get(i);
			if (leaf == null || !MOVEMENT.matcher(leaf).find())
			{
				continue;
			}
			List<String> list = neighbours.computeIfAbsent(leaf, x -> new ArrayList<>());
			for (int j = i - 1; j >= 0; j--)
			{
				if (leaves.get(j) != null && !list.contains(leaves.get(j)))
				{
					list.add(leaves.get(j));
				}
			}
			for (int j = i + 1; j < leaves.size(); j++)
			{
				if (leaves.get(j) != null && !list.contains(leaves.get(j)))
				{
					list.add(leaves.get(j));
				}
			}
		}
		for (JsonObject k : kids)
		{
			collectNeighbours(k, seen);
		}
	}

	/**
	 * Every leaf the machine can pick with a met condition for a quest variable value, with the path to it (outer step names first). For the
	 * coverage tests. As the machine runs: a condition it cannot read (Quest Helper's settings, an item on the ground) stops the list there, so the
	 * entries after it and the default are never picked; a leaf reached only through defaults is not a pick (the old logic decides).
	 */
	List<List<String>> leafPaths(int varValue)
	{
		List<List<String>> out = new ArrayList<>();
		JsonElement root = stages.get(String.valueOf(varValue));
		if (root != null)
		{
			walkLeaves(root, new ArrayList<String>(), out, 0, false);
		}
		return out;
	}

	private void walkLeaves(JsonElement ref, List<String> path, List<List<String>> out, int depth, boolean strong)
	{
		if (depth > 40)
		{
			return;
		}
		JsonObject n = node(ref);
		List<String> here = new ArrayList<>(path);
		if (n.has("n"))
		{
			here.add(n.get("n").getAsString());
		}
		if (n.has("s"))
		{
			if (strong)
			{
				here.add(n.get("s").getAsString());
				out.add(here);
			}
			return;
		}
		if (n.has("c"))
		{
			for (JsonElement entry : n.getAsJsonArray("c"))
			{
				JsonArray pair = entry.getAsJsonArray();
				JsonElement cond = pair.get(0);
				if (directlyUnreadable(cond))
				{
					// The machine stops here: "does not decide".
					return;
				}
				// An "and" with an unreadable part is never true (false or unknown): its step is never picked, but the next entries may be.
				if (!(isAnd(cond) && unreadable(cond, 0)))
				{
					walkLeaves(pair.get(1), here, out, depth + 1, true);
				}
			}
		}
		if (n.has("d"))
		{
			walkLeaves(n.get("d"), here, out, depth + 1, strong);
		}
	}

	private JsonObject condObject(JsonElement cond)
	{
		if (cond == null)
		{
			return null;
		}
		if (cond.isJsonPrimitive())
		{
			return reqs.getAsJsonObject(cond.getAsString());
		}
		return cond.isJsonObject() ? cond.getAsJsonObject() : null;
	}

	private boolean directlyUnreadable(JsonElement cond)
	{
		JsonObject o = condObject(cond);
		return o == null || o.has("o") && "?".equals(o.get("o").getAsString());
	}

	private boolean isAnd(JsonElement cond)
	{
		JsonObject o = condObject(cond);
		return o != null && o.has("o") && ("and".equals(o.get("o").getAsString()) || "nand".equals(o.get("o").getAsString()));
	}

	/** A condition the plugin cannot read ("o": "?"), directly or inside "and"/"or"/"nand". */
	private boolean unreadable(JsonElement cond, int depth)
	{
		if (cond == null || depth > 20)
		{
			return false;
		}
		JsonObject o;
		if (cond.isJsonPrimitive())
		{
			o = reqs.getAsJsonObject(cond.getAsString());
		}
		else if (cond.isJsonObject())
		{
			o = cond.getAsJsonObject();
		}
		else
		{
			return false;
		}
		if (o == null)
		{
			return true;
		}
		if (o.has("o") && "?".equals(o.get("o").getAsString()))
		{
			return true;
		}
		if (o.has("a") && o.get("a").isJsonArray())
		{
			for (JsonElement x : o.getAsJsonArray("a"))
			{
				if (unreadable(x, depth + 1))
				{
					return true;
				}
			}
		}
		return false;
	}

	/** The names of stages' variable values this machine has. */
	List<Integer> stageValues()
	{
		List<Integer> out = new ArrayList<>();
		for (String k : stages.keySet())
		{
			out.add(Integer.parseInt(k));
		}
		Collections.sort(out);
		return out;
	}

	/** Whether Quest Helper has a step for this value of the quest variable. */
	boolean hasStage(int varValue)
	{
		return stages.has(String.valueOf(varValue));
	}

	/**
	 * "By default" steps that are an answer, not a fallback: every condition before them was read and is false. Dragon Slayer I after sailing: not
	 * on Crandor, not in the volcano and no shortcut opened means the ship must be repaired again (OSRS Wiki; a live death at Elvarg showed
	 * "climb down the hole" instead).
	 */
	private static final java.util.Set<String> DECISIVE_DEFAULTS = java.util.Collections.singleton("repairShipAgainAndSail");

	/** The machine's pick for a quest variable value, exactly as Quest Helper decides it (the golden reference). */
	Verdict resolve(int varValue, Facts facts, Session session)
	{
		JsonElement root = stages.get(String.valueOf(varValue));
		if (root == null)
		{
			return Verdict.UNDECIDED;
		}
		return resolveNode(root, facts, session, new ArrayList<String>(), false, 0);
	}

	/** What the guide follows: resolve, with a decisive "by default" step taken as an answer. */
	Verdict decide(int varValue, Facts facts, Session session)
	{
		Verdict v = resolve(varValue, facts, session);
		if (!v.isStrong() && !v.isUndecided() && DECISIVE_DEFAULTS.contains(v.getLeaf()))
		{
			return new Verdict(v.getLeaf(), v.getPath(), true, false);
		}
		return v;
	}

	/** The steps the leaf "enters": itself and the parents from addSubSteps. */
	List<String> aliases(String leaf)
	{
		List<String> out = alias.get(leaf);
		return out == null ? Collections.<String>emptyList() : out;
	}

	// ---------------------------------------------------------------- nodes

	private JsonObject node(JsonElement ref)
	{
		if (ref.isJsonPrimitive())
		{
			JsonObject n = nodes.getAsJsonObject(ref.getAsString());
			return n == null ? new JsonObject() : n;
		}
		return ref.getAsJsonObject();
	}

	private Verdict resolveNode(JsonElement ref, Facts f, Session s, List<String> path, boolean strong, int depth)
	{
		if (depth > 40)
		{
			return Verdict.UNDECIDED;
		}
		JsonObject n = node(ref);
		List<String> here = new ArrayList<>(path);
		if (n.has("n"))
		{
			here.add(n.get("n").getAsString());
		}
		if (n.has("s"))
		{
			here.add(n.get("s").getAsString());
			return new Verdict(n.get("s").getAsString(), here, strong, false);
		}
		JsonElement lastPossible = null;
		JsonArray entries = n.has("c") ? n.getAsJsonArray("c") : new JsonArray();
		for (JsonElement entry : entries)
		{
			JsonArray pair = entry.getAsJsonArray();
			JsonElement child = pair.get(1);
			boolean locked = locked(node(child), f, s);
			Boolean r = ev(pair.get(0), f, s);
			if (Boolean.TRUE.equals(r) && !locked)
			{
				return resolveNode(child, f, s, here, true, depth + 1);
			}
			if (r == null && !locked)
			{
				return Verdict.UNDECIDED;
			}
			if (!locked)
			{
				lastPossible = child;
			}
		}
		JsonElement def = n.get("d");
		if (def == null)
		{
			return Verdict.UNDECIDED;
		}
		if (locked(node(def), f, s) && lastPossible != null)
		{
			return resolveNode(lastPossible, f, s, here, strong, depth + 1);
		}
		return resolveNode(def, f, s, here, strong, depth + 1);
	}

	private boolean locked(JsonObject n, Facts f, Session s)
	{
		return n.has("l") && Boolean.TRUE.equals(ev(n.get("l"), f, s));
	}

	// ---------------------------------------------------------------- conditions

	private static final String[] NO_TEXT = new String[0];

	Boolean ev(JsonElement ref, Facts f, Session s)
	{
		JsonObject n;
		Object key;
		if (ref.isJsonPrimitive())
		{
			String k = ref.getAsString();
			n = reqs.getAsJsonObject(k);
			key = n;
		}
		else
		{
			n = ref.getAsJsonObject();
			key = n;
		}
		if (n == null)
		{
			return null;
		}
		boolean latch = n.has("latch");
		String keep = n.has("keep") ? n.get("keep").getAsString() : null;
		if ((latch && Boolean.TRUE.equals(s.latched.get(key))) || (keep != null && s.kept(keep)))
		{
			return Boolean.TRUE;
		}
		Boolean v = evNode(n, f, s);
		if (latch && Boolean.TRUE.equals(v))
		{
			s.latched.put(key, Boolean.TRUE);
		}
		if (keep != null && Boolean.TRUE.equals(v))
		{
			s.keep(keep);
		}
		return v;
	}

	private Boolean evNode(JsonObject n, Facts f, Session s)
	{
		String o = n.get("o").getAsString();
		switch (o)
		{
			case "and":
			case "or":
			case "nor":
			case "nand":
				return logic(o, n.getAsJsonArray("a"), f, s);
			case "count":
			{
				int passed = 0;
				for (JsonElement a : n.getAsJsonArray("a"))
				{
					Boolean v = ev(a, f, s);
					if (v == null)
					{
						return null;
					}
					if (v)
					{
						passed++;
					}
				}
				return compare(passed, n.get("op").getAsString(), n.get("q").getAsInt());
			}
			case "true":
				return Boolean.TRUE;
			case "item":
			{
				if (!n.has("ids"))
				{
					return null;
				}
				int need = n.has("q") ? n.get("q").getAsInt() : 1;
				if (n.has("l"))
				{
					// The quest counts what was handed in: Fred's 20 balls of wool less those he has.
					int[] left = ints(n.getAsJsonArray("l"));
					need = Math.max(1, Math.min(need, left[0] - f.varp(left[1])));
				}
				return f.items(ints(n.getAsJsonArray("ids")), n.has("eq"), n.has("bank")) >= need;
			}
			case "zone":
			{
				int[] p = f.position();
				if (p == null)
				{
					return Boolean.FALSE;
				}
				boolean inside = false;
				for (JsonElement z : n.getAsJsonArray("z"))
				{
					if (inZone(ints(z.getAsJsonArray()), p[0], p[1], p[2]))
					{
						inside = true;
						break;
					}
				}
				return inside != n.has("out");
			}
			case "vb":
				return varCondition(f.varbit(n.get("id").getAsInt()), n);
			case "vp":
				return varCondition(f.varp(n.get("id").getAsInt()), n);
			case "chat":
				return seen(f, n, "GAMEMESSAGE", "ENGINE", "SPAM");
			case "mes":
				return seen(f, n, "MESBOX");
			case "dlg":
				return dialog(f, n);
			case "look":
			{
				Integer shows = f.look(n.has("w") ? n.get("w").getAsString().charAt(0) : ' ', ints(n.getAsJsonArray("id")));
				return shows != null && (!n.has("v") || shows == n.get("v").getAsInt());
			}
			case "self":
				return compare(f.self(n.get("w").getAsString()), n.get("op").getAsString(), n.get("v").getAsInt());
			case "wt":
			{
				List<String> texts = f.widget(n.get("g").getAsInt(), n.get("c").getAsInt(), n.has("ch"));
				if (texts == null)
				{
					return Boolean.FALSE;
				}
				for (String m : strings(n.getAsJsonArray("m")))
				{
					for (String t : texts)
					{
						if (t != null && t.contains(m))
						{
							return Boolean.TRUE;
						}
					}
				}
				return Boolean.FALSE;
			}
			case "npc":
				return f.npc(n.get("id").getAsInt(), n.has("z") ? ints(n.getAsJsonArray("z")) : null);
			case "obj":
				return f.object(ints(n.getAsJsonArray("ids")), n.has("z") ? ints(n.getAsJsonArray("z")) : null);
			case "hint":
				return f.hintNpc(ints(n.getAsJsonArray("ids")));
			case "ground":
				return f.ground(ints(n.getAsJsonArray("ids")), n.has("z") ? ints(n.getAsJsonArray("z")) : null);
			case "skill":
				return f.skill(n.get("s").getAsString()) >= n.get("l").getAsInt();
			case "quest":
			{
				String st = f.quest(n.get("q").getAsString());
				return st == null ? null : st.equals(n.get("st").getAsString());
			}
			default:
				return null;
		}
	}

	private Boolean logic(String op, JsonArray args, Facts f, Session s)
	{
		boolean anyTrue = false;
		boolean anyFalse = false;
		boolean anyUnknown = false;
		for (JsonElement a : args)
		{
			Boolean v = ev(a, f, s);
			if (v == null)
			{
				anyUnknown = true;
			}
			else if (v)
			{
				anyTrue = true;
			}
			else
			{
				anyFalse = true;
			}
		}
		switch (op)
		{
			case "and":
				return anyFalse ? Boolean.FALSE : anyUnknown ? null : Boolean.TRUE;
			case "or":
				return anyTrue ? Boolean.TRUE : anyUnknown ? null : Boolean.FALSE;
			case "nor":
				return anyTrue ? Boolean.FALSE : anyUnknown ? null : Boolean.TRUE;
			default:
				return anyFalse ? Boolean.TRUE : anyUnknown ? null : Boolean.FALSE;
		}
	}

	private static boolean compare(int a, String op, int b)
	{
		switch (op)
		{
			case ">":
				return a > b;
			case "<":
				return a < b;
			case "<=":
				return a <= b;
			case ">=":
				return a >= b;
			case "!=":
				return a != b;
			default:
				return a == b;
		}
	}

	private static Boolean varCondition(int value, JsonObject n)
	{
		if (n.has("bit"))
		{
			boolean set = ((value >> n.get("bit").getAsInt()) & 1) == 1;
			return set == (n.get("set").getAsInt() == 1);
		}
		if (n.has("vs"))
		{
			int v = n.has("sh") ? value >> n.get("sh").getAsInt() : value;
			for (int x : ints(n.getAsJsonArray("vs")))
			{
				if (v == x)
				{
					return Boolean.TRUE;
				}
			}
			return Boolean.FALSE;
		}
		String op = n.has("op") ? n.get("op").getAsString() : "==";
		int want = n.has("v") ? n.get("v").getAsInt() : 0;
		return compare(value, op, want);
	}

	static boolean inZone(int[] z, int x, int y, int plane)
	{
		return z[0] <= x && x <= z[2] && z[1] <= y && y <= z[3] && z[4] <= plane && plane <= z[5];
	}

	private Boolean seen(Facts f, JsonObject n, String... types)
	{
		List<String> msgs = strings(n.getAsJsonArray("m"));
		for (Event e : f.events())
		{
			boolean typeOk = false;
			for (String t : types)
			{
				typeOk |= t.equals(e.getType());
			}
			if (!typeOk)
			{
				continue;
			}
			String clean = sanitize(e.getText());
			for (String m : msgs)
			{
				if (e.getText().contains(m) || clean.contains(m))
				{
					return Boolean.TRUE;
				}
			}
		}
		return Boolean.FALSE;
	}

	private Boolean dialog(Facts f, JsonObject n)
	{
		List<String> msgs = strings(n.getAsJsonArray("m"));
		String who = n.has("who") ? n.get("who").getAsString() : null;
		for (Event e : f.events())
		{
			if (!"DIALOG".equals(e.getType()))
			{
				continue;
			}
			String s = sanitize(e.getText());
			if (who != null && !s.contains(who + "|"))
			{
				continue;
			}
			for (String m : msgs)
			{
				if (s.contains(m))
				{
					return Boolean.TRUE;
				}
			}
		}
		return Boolean.FALSE;
	}

	/** Like RuneLite's Text.sanitize: without <...> tags, a non-breaking space becomes a space. */
	static String sanitize(String s)
	{
		return s.replaceAll("<[^>]*>", "").replace(' ', ' ');
	}

	private static int[] ints(JsonArray a)
	{
		int[] out = new int[a.size()];
		for (int i = 0; i < out.length; i++)
		{
			out[i] = a.get(i).getAsInt();
		}
		return out;
	}

	private static List<String> strings(JsonArray a)
	{
		List<String> out = new ArrayList<>();
		if (a != null)
		{
			for (JsonElement e : a)
			{
				out.add(e.getAsString());
			}
		}
		return out;
	}

	// ---------------------------------------------------------------- loading

	private static volatile Map<String, QhMachine> loaded;

	/** The machines of all the route's quests, keyed by route step (S2-09). From the plugin resource; with no resource the list is empty. */
	static Map<String, QhMachine> all()
	{
		Map<String, QhMachine> m = loaded;
		if (m == null)
		{
			m = parse(QhMachine.class.getResourceAsStream("questMachines.json"));
			loaded = m;
		}
		return m;
	}

	static Map<String, QhMachine> parse(InputStream in)
	{
		Map<String, QhMachine> out = new HashMap<>();
		if (in == null)
		{
			return out;
		}
		try (InputStreamReader r = new InputStreamReader(in, StandardCharsets.UTF_8))
		{
			JsonObject root = new JsonParser().parse(r).getAsJsonObject();
			for (Map.Entry<String, JsonElement> e : root.getAsJsonObject("quests").entrySet())
			{
				out.put(e.getKey(), new QhMachine(e.getValue().getAsJsonObject()));
			}
		}
		catch (IOException | RuntimeException ex)
		{
			// Without machines the plugin works by the old rules (place and items).
			return new HashMap<>();
		}
		return out;
	}

	/** The stage line the leaf picked: by line key (k): the leaf, its parents from addSubSteps or nested conditional steps. -1 means no such line. */
	int lineFor(Verdict v, List<TargetStages.StageLine> lines)
	{
		if (v == null || v.getLeaf() == null)
		{
			return -1;
		}
		List<String> names = new ArrayList<>();
		for (int i = v.getPath().size() - 1; i >= 0; i--)
		{
			String name = v.getPath().get(i);
			names.add(name);
			names.addAll(aliases(name));
		}
		for (String name : names)
		{
			for (int i = 0; i < lines.size(); i++)
			{
				if (name.equals(lines.get(i).getK()))
				{
					return i;
				}
			}
		}
		// A step that only moves the player (go down the ladder, enter the cave) has no line: show the line of the step it leads to. Before, the
		// guide stayed on the line the player had just finished (The Corsair Curse: "Talk to Colin" until the player went down the stairs).
		List<String> next = neighbours.get(v.getLeaf());
		if (next != null)
		{
			for (String near : next)
			{
				List<String> candidates = new ArrayList<>();
				candidates.add(near);
				candidates.addAll(aliases(near));
				for (String name : candidates)
				{
					for (int i = 0; i < lines.size(); i++)
					{
						if (name.equals(lines.get(i).getK()))
						{
							return i;
						}
					}
				}
			}
		}
		return -1;
	}
}
