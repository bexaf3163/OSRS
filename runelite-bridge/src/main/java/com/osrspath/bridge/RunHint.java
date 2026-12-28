package com.osrspath.bridge;

import com.osrspath.bridge.HudModel.Icon;
import com.osrspath.bridge.HudModel.Line;
import com.osrspath.bridge.HudModel.Tone;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.IntUnaryOperator;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import lombok.Data;
import net.runelite.api.gameval.VarbitID;

/** A run that grows on its own (snapshot part "runs", since 2.312.0): herbs, trees, bird houses. The Advice tab shows it; nothing is planted. */
@Data
class RunHint
{
	static final int MAX = 8;
	private static final Pattern PATCH = Pattern.compile("in the (allotment|herb|flower|hops|bush|cactus|belladonna|mushroom|seaweed|(?:[a-z]+ )?tree)\\b");
	/** The tool leprechaun's store by name key. */
	private static final Map<String, int[]> LEPRECHAUN = Map.of(
		"rake", new int[] {VarbitID.FARMING_TOOLS_RAKE, VarbitID.FARMING_TOOLS_EXTRARAKES},
		"seed dibber", new int[] {VarbitID.FARMING_TOOLS_DIBBER, VarbitID.FARMING_TOOLS_EXTRADIBBERS},
		"spade", new int[] {VarbitID.FARMING_TOOLS_SPADE, VarbitID.FARMING_TOOLS_EXTRASPADES},
		"magic secateurs", new int[] {VarbitID.FARMING_TOOLS_SECATEURS, VarbitID.FARMING_TOOLS_EXTRASECATEURS},
		"ultracompost", new int[] {VarbitID.FARMING_TOOLS_ULTRACOMPOST});
	/** Tiles around a patch that count as having been there. */
	private static final int NEAR = 15;

	private String id;
	private String title;
	private String crop;
	/** Minutes from planting to ready. */
	private int every;
	private String text;
	/** When it is ready, in ms; null means its timer never ran. */
	private Long readyAt;
	private List<TargetStages.Spot> places;
	/** The bag (since 2.325.0): the items of one place, and the tools of the whole run. */
	private List<TargetGuide.ChecklistItem> each;
	private List<String> tools;
	/** What to do at a place (since 2.326.0): "harvest, compost, plant". */
	private String here;
	/** The patches: outlined while the arrow of the run is on. */
	private List<Integer> objects;
	/** The places passed on this run: the arrow goes on to the others. */
	private transient Set<String> passed = new HashSet<>();
	/** The places the game told a planting at, and when the last one was, in ms. */
	private transient Set<String> planted = new HashSet<>();
	private transient long plantedAt;
	/** A run that left places out is over this long after its last planting. */
	private static final long LEFT_OUT_MS = 10 * 60_000L;

	/** "You plant ..." at this tile: true once the whole run is planted. */
	boolean plant(int x, int y, long now)
	{
		TargetStages.Spot at = places.stream().filter(p -> Math.abs(p.getX() - x) <= NEAR && Math.abs(p.getY() - y) <= NEAR)
			.min(Comparator.comparingInt(p -> Math.max(Math.abs(p.getX() - x), Math.abs(p.getY() - y)))).orElse(null);
		if (at == null)
		{
			return false;
		}
		passed.add(at.getLabel());
		planted.add(at.getLabel());
		plantedAt = now;
		return planted.size() >= places.size();
	}

	/** What the places left take, without what waits at the tool leprechaun next to them. */
	List<TargetGuide.ChecklistItem> bag(IntUnaryOperator varbit)
	{
		List<TargetGuide.ChecklistItem> out = new ArrayList<>();
		int left = places.size() - planted.size();
		ActiveTarget.nonNull(each).forEach(i -> add(out, i.name, i.count * left - stored(i.name, varbit)));
		ActiveTarget.nonNull(tools).forEach(t -> add(out, t, 1 - stored(t, varbit)));
		return out;
	}

	private static void add(List<TargetGuide.ChecklistItem> out, String name, int count)
	{
		if (count > 0)
		{
			TargetGuide.ChecklistItem i = new TargetGuide.ChecklistItem();
			i.name = name;
			i.count = count;
			out.add(i);
		}
	}

	private static int stored(String name, IntUnaryOperator varbit)
	{
		int n = Arrays.stream(LEPRECHAUN.getOrDefault(ActiveTarget.nameKey(name), new int[0])).map(varbit).sum();
		return name.equals("Magic secateurs") && varbit.applyAsInt(VarbitID.FARMING_TOOLS_FAIRYSECATEURS) == 0 ? 0 : n;
	}

	/** "You plant a marigold seed in the flower patch." beside the herbs is not this run's. Words without a patch count, as a bird house (null) does. */
	boolean isAbout(String planted)
	{
		Matcher m = PATCH.matcher(planted == null ? "" : planted);
		return !m.find() || title.equalsIgnoreCase(m.group(1) + " run");
	}

	static boolean reads(int varbit)
	{
		return LEPRECHAUN.values().stream().anyMatch(ids -> Arrays.stream(ids).anyMatch(id -> id == varbit));
	}

	/** Whether this patch was planted on this run: its outline goes. */
	boolean isPlanted(int x, int y)
	{
		return places.stream().anyMatch(p -> planted.contains(p.getLabel()) && Math.abs(p.getX() - x) <= NEAR && Math.abs(p.getY() - y) <= NEAR);
	}

	/** Whether the arrow leads to a place of this run. */
	boolean leadsTo(NavTarget n)
	{
		return places.stream().anyMatch(p -> label(p).equals(n.getLabel()));
	}

	/** The card's title beside a patch: "Falador: harvest, compost, plant (Ranarr)". */
	String titleAt(NavTarget place)
	{
		return here == null ? null : place.getLabel().substring(0, place.getLabel().indexOf(':') + 2) + here + " (" + crop + ")";
	}

	private String label(TargetStages.Spot place)
	{
		return place.getLabel() + ": " + title.toLowerCase(java.util.Locale.ROOT);
	}

	/** A bird house's value is a multiple of 3 once its seeds are in (RuneLite). Only the filling is a planting, not the first sight of it. */
	static boolean seeded(int before, int now)
	{
		return before > 0 && before % 3 != 0 && now > 0 && now % 3 == 0;
	}

	boolean leftOut(long now)
	{
		return plantedAt > 0 && now - plantedAt > LEFT_OUT_MS;
	}

	/** The timer starts: the places are open again for the next run. */
	void start(long now)
	{
		passed.clear();
		planted.clear();
		plantedAt = 0;
		readyAt = now + every * 60_000L;
	}

	/** The app sent the run again: what is planted stays planted. */
	void keep(RunHint old)
	{
		passed.addAll(old.passed);
		planted.addAll(old.planted);
		plantedAt = old.plantedAt;
	}

	static String problem(List<RunHint> runs)
	{
		if (runs == null)
		{
			return null;
		}
		return runs.size() > MAX || runs.stream().anyMatch(r -> r == null || r.id == null || r.title == null || r.crop == null || r.text == null || r.every <= 0
			|| ActiveTarget.tooLong(r.id) || ActiveTarget.tooLong(r.title) || ActiveTarget.tooLong(r.crop) || ActiveTarget.tooLong(r.text) || r.places == null || r.places.isEmpty()
			|| r.places.size() > TargetStages.Stage.MAX_BANKS || r.places.stream().anyMatch(p -> p == null || p.problem() != null) || r.badBag()) ? "invalid run" : null;
	}

	private boolean badBag()
	{
		return ActiveTarget.nonNull(each).size() > MAX || ActiveTarget.nonNull(tools).size() > MAX || ActiveTarget.nonNull(objects).size() > 32 || ActiveTarget.tooLong(here)
			|| ActiveTarget.nonNull(each).stream().anyMatch(i -> i == null || badName(i.name) || i.count < 1 || i.count > TargetStages.Pre.MAX_COUNT)
			|| ActiveTarget.nonNull(tools).stream().anyMatch(RunHint::badName) || ActiveTarget.nonNull(objects).contains(null);
	}

	private static boolean badName(String name)
	{
		return name == null || name.isEmpty() || ActiveTarget.tooLong(name);
	}

	/** Ready runs with their two buttons first, then the timers. */
	static List<Line> lines(List<RunHint> runs, long now)
	{
		List<Line> ready = new ArrayList<>();
		List<Line> growing = new ArrayList<>();
		for (int i = 0; i < runs.size(); i++)
		{
			RunHint r = runs.get(i);
			long left = r.readyAt == null ? 0 : (r.readyAt - now + 59_999) / 60_000;
			if (left > 0)
			{
				growing.add(Line.small(Icon.DOT, r.title + " in " + (left < 90 ? left + " min" : Math.round(left / 60.0) + " h") + ": " + r.crop, Tone.MUTED).withHint(r.text));
				continue;
			}
			ready.add(new Line(Icon.GO, r.title + " ready: " + r.crop, r.passed.size() + " / " + r.places.size(), Tone.LINK, true, GuideList.Action.run(i),
				r.text + " Click for the arrow to the nearest place left."));
			ready.add(new Line(Icon.CHECK, "Planted: start the timer", null, Tone.LINK, true, GuideList.Action.planted(i), "Click when every place is planted. The app then counts down to the next run."));
		}
		ready.addAll(growing);
		return ready;
	}

	/** The nearest place not passed on this run; from the first again when all were. */
	NavTarget next(int x, int y)
	{
		Comparator<TargetStages.Spot> near = Comparator.comparingInt(p -> Math.max(Math.abs(p.getX() - x), Math.abs(p.getY() - y)));
		places.stream().filter(p -> Math.abs(p.getX() - x) <= NEAR && Math.abs(p.getY() - y) <= NEAR).forEach(p -> passed.add(p.getLabel()));
		TargetStages.Spot to = places.stream().filter(p -> !passed.contains(p.getLabel())).min(near).orElse(null);
		if (to == null)
		{
			passed.clear();
			to = places.stream().filter(p -> !planted.contains(p.getLabel())).min(near).orElseGet(() -> places.get(0));
		}
		return to.navTarget(label(to));
	}
}
