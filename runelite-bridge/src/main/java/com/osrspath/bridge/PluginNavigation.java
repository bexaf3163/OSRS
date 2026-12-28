package com.osrspath.bridge;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import lombok.Getter;
import net.runelite.api.Client;
import net.runelite.api.GameState;
import net.runelite.api.ItemContainer;
import net.runelite.api.NPC;
import net.runelite.api.NPCComposition;
import net.runelite.api.ObjectComposition;
import net.runelite.api.Player;
import net.runelite.api.Prayer;
import net.runelite.api.Quest;
import net.runelite.api.Skill;
import net.runelite.api.Tile;
import net.runelite.api.coords.LocalPoint;
import net.runelite.api.coords.WorldPoint;
import net.runelite.api.gameval.InterfaceID;
import net.runelite.api.gameval.InventoryID;
import net.runelite.client.events.PluginMessage;
import net.runelite.client.plugins.Plugin;
import net.runelite.client.ui.overlay.worldmap.WorldMapPoint;

/** Temporary target: a place from the map or a shop; Where to go: arrow, Shortest Path, HUD: a section of {@link OsrsPathBridgePlugin}, which owns the injected services and the state the sections share. */
final class PluginNavigation
{
	private final OsrsPathBridgePlugin plugin;

	PluginNavigation(OsrsPathBridgePlugin plugin)
	{
		this.plugin = plugin;
	}

	/** The Shortest Path plugin (Plugin Hub): its public API is a PluginMessage in the "shortestpath" namespace. */
	static final String SHORTEST_PATH_CLASS = "shortestpath.ShortestPathPlugin";

	static final String SHORTEST_PATH_NS = "shortestpath";

	/** Closer than this many tiles to the temporary target's place means arrived. */
	static final int NAV_ARRIVED = 3;

	/** The world map marker: where the arrow points. */
	private WorldMapPoint mapPoint;

	/** NPC and object names by id for via labels: definitions are not free and do not change. */
	private final Map<Integer, String> npcDefNames = new HashMap<>();

	private final Map<Integer, String> objDefNames = new HashMap<>();

	private Plugin shortestPath;
	/** The fight rows on the card now. */
	private List<HudModel.Line> fightRows = new ArrayList<>();
	/** The run lines on the card now. */
	private List<HudModel.Line> runRows = new ArrayList<>();
	/** The way is drawn this many tiles around the player. */
	private static final int WAY_DRAWN = 25;
	private WorldPoint bend;
	/** The app's walk to the arrow's place, and where it was asked for last. */
	private WalkLine walk;
	private WorldPoint walkAskedTo;
	private WorldPoint walkAskedFrom;
	@Getter
	private List<LocalPoint> wayTiles = java.util.Collections.emptyList();
	/** The safespots and traps of the card's line. */
	@Getter
	private List<ActiveTarget.GroundTile> marks = java.util.Collections.emptyList();
	/** The buttons of the card's line. */
	private List<int[]> lineButtons = java.util.Collections.emptyList();
	private Puzzle puzzle;
	/** What to click now: the line's buttons or its puzzle's next piece, and the choice in a travel window. Counted again once per tick. */
	private List<int[]> buttons = java.util.Collections.emptyList();
	private boolean windowMoved;
	private long shownMinute;

	void applyNav(NavTarget t)
	{
		plugin.quests.navSticky = false;
		if (t == null)
		{
			if (plugin.navTarget != null)
			{
				finishNav("cleared");
			}
			return;
		}
		plugin.navTarget = t;
		plugin.quests.updateRun();
		plugin.snapshot.navViaTransport = false;
		plugin.debug.tel("nav", "event", "set", "label", t.getLabel(), "x", t.getX(), "y", t.getY(), "plane", t.getPlane(), "purchase", t.isPurchase());
		plugin.near = false;
		plugin.lastPosition = null;
		scanNavNpcs();
		if (t.isInScene())
		{
			plugin.highlights.rescan();
		}
		if (plugin.server != null)
		{
			// The app learns the target even if it was chosen in the game (the "What you need" list, the panel), and shows the same one.
			plugin.server.navSet(t);
		}
		updateNavigation();
		updateHud();
	}

	private final BagArrow bagArrow = new BagArrow();

	/** On a gathering step a full bag turns the arrow to its bank, and a free slot turns it back. Called when the bag or the step changed. */
	void followBag()
	{
		ItemContainer bag = plugin.client.getItemContainer(InventoryID.INV);
		NavTarget next = bagArrow.update(plugin.target == null || !plugin.config.autoNavigation() ? null : plugin.target.getBagFull(), bag == null ? 0 : bag.count(), plugin.navTarget);
		if (next == plugin.navTarget)
		{
			return;
		}
		if (next == null)
		{
			finishNav("cleared");
		}
		else
		{
			applyNav(next);
		}
	}

	/** Clear the temporary target: the arrow and HUD return to the step, and the app learns why. */
	void finishNav(String reason)
	{
		NavTarget done = plugin.navTarget;
		plugin.debug.tel("nav", "event", "done", "reason", reason, "label", done == null ? null : done.getLabel());
		plugin.quests.navSticky = false;
		plugin.navTarget = null;
		plugin.quests.updateRun();
		plugin.navNpcs.clear();
		plugin.snapshot.navViaTransport = false;
		if (done != null && done.isInScene())
		{
			plugin.highlights.rescan();
		}
		plugin.near = false;
		plugin.lastPosition = null;
		if (plugin.server != null && done != null)
		{
			plugin.server.navDone(reason, done);
		}
		updateNavigation();
		updateHud();
	}

	/** The bag's count of the arrow's item when the arrow started: 1 feather in the bag does not end a trip to buy 300. */
	private NavTarget countedFor;
	private int countAtStart;

	boolean hasNavItem()
	{
		NavTarget t = plugin.navTarget;
		if (t != countedFor)
		{
			countedFor = t;
			countAtStart = t == null || !t.isPurchase() ? 0 : bagCount(t, plugin.carried, plugin.noted);
		}
		return obtained(t, plugin.carried, plugin.noted, countAtStart);
	}

	static int bagCount(NavTarget t, ItemCounts carried, ItemCounts noted)
	{
		return ItemCounts.sum(carried, noted).count(t.getItemId(), t.getItemName());
	}

	/** A temporary target's heading: a bank trip the app names ("Edgeville Bank: take Gold bar") says take, an item to get says buy, a place says go to. */
	static String heading(NavTarget t)
	{
		String label = t.getLabel();
		int take = label == null ? -1 : label.indexOf(": take ");
		if (take > 0) return "Take " + label.substring(take + 7) + " from " + label.substring(0, take);
		List<String> sellers = t.getNpcNames();
		if (t.isPurchase()) return "Buy " + (t.getItemName() != null ? t.getItemName() : label) + (sellers != null && !sellers.isEmpty() ? " from " + sellers.get(0) : "");
		return FundingHint.isArrow(label) ? FundingHint.arrowText(label) : "Go to: " + label;
	}

	/** A purchase is in hand once the bag holds more of the item or its banknotes (how the Grand Exchange hands it out) than before the arrow. */
	static boolean obtained(NavTarget t, ItemCounts carried, ItemCounts noted, int before)
	{
		return t != null && t.isPurchase() && bagCount(t, carried, noted) > before;
	}

	/** Arrived at the place (for a target without an item): the same tile of the plane, no farther than three tiles. */
	boolean arrived(WorldPoint pos)
	{
		NavTarget t = plugin.navTarget;
		// A place of a run is done once it is planted.
		return t != null && plugin.quests.run == null && !plugin.quests.navSticky && !t.isPurchase() && pos.getPlane() == t.getPlane()
			&& DangerRadar.distanceSq(pos.getX(), pos.getY(), t.getX(), t.getY()) <= NAV_ARRIVED * NAV_ARRIVED;
	}

	boolean navMatches(NPC npc)
	{
		NavTarget t = plugin.navTarget;
		if (t == null || npc == null || t.getNpcNameSet().isEmpty())
		{
			return false;
		}
		NPCComposition c = npc.getTransformedComposition();
		String name = c != null ? c.getName() : npc.getName();
		return name != null && t.getNpcNameSet().contains(ActiveTarget.nameKey(name));
	}

	private void scanNavNpcs()
	{
		plugin.navNpcs.clear();
		if (plugin.navTarget == null || plugin.navTarget.getNpcNameSet().isEmpty() || plugin.client.getGameState() != GameState.LOGGED_IN)
		{
			return;
		}
		for (NPC npc : plugin.client.getTopLevelWorldView().npcs())
		{
			if (navMatches(npc))
			{
				plugin.navNpcs.add(npc);
			}
		}
	}

	/** For the big arrow: the current path point while the player is in the game; null means do not draw the arrow. */
	WorldPoint arrowTarget()
	{
		return plugin.client.getGameState() != GameState.LOGGED_IN ? null : bend != null ? bend : navTarget();
	}

	/** "✓ Close" from the HUD, with the same protection against flicker at the boundary. A hedge away in a maze is not close. */
	boolean isNavNear()
	{
		return plugin.near && bend == null;
	}

	/** The skill for the lamp in the bag, otherwise the one the quest's last line names for its reward. */
	private int[] rewardSkill()
	{
		TargetStages.StageLine l = cardLine();
		return plugin.snapshot.cleanupLines().stream().filter(c -> "use".equals(c.getAction())).map(c -> LampWindow.button(c.getWhy())).filter(java.util.Objects::nonNull)
			.findFirst().orElseGet(() -> l == null ? null : LampWindow.button(l.getT()));
	}

	List<int[]> getButtons()
	{
		if (windowMoved)
		{
			windowMoved = false;
			PuzzleWindow window = new PuzzleWindow(plugin.client, plugin.quests::told);
			PrepPlan prep = plugin.snapshot.prep;
			PrepEnvelope.DecisionRef.First first = plugin.snapshot.first();
			List<int[]> shown = new ArrayList<>(puzzle == null ? lineButtons : puzzle.buttons(window));
			for (Puzzle p : new Puzzle[] {prep != null && prep.hasTransport() ? prep.getRecommendedTransport().getPuzzle() : null,
				first == null ? null : first.getPuzzle(), plugin.target == null ? null : plugin.target.getPuzzle()})
			{
				shown.addAll(p == null ? java.util.Collections.emptyList() : p.buttons(window));
			}
			int[] potions = plugin.player.potionButton();
			if (potions != null)
			{
				shown.add(potions);
			}
			int[] skill = plugin.client.getWidget(InterfaceID.Xpreward.UNIVERSE) == null ? null : rewardSkill();
			if (skill != null)
			{
				shown.add(skill);
			}
			buttons = shown;
		}
		return buttons;
	}

	void onGameTick()
	{
		windowMoved = true;
	}

	void applyWalk(WalkLine w)
	{
		walk = w;
		WorldPoint to = !w.isApart() ? null : new WorldPoint(w.getTo().getX(), w.getTo().getY(), w.getTo().getPlane());
		if (to != null && Navigation.layer(to.getY()) != 0)
		{
			otherCave = to;
			portalFor = null;
		}
		// Across the sea the arrow goes to the dock by itself, once for each place.
		else if (to != null && !to.equals(shipped) && plugin.navTarget == null && ridesFrom(plugin.snapshot.prep) && leadToTransport())
		{
			shipped = to;
		}
		followWay();
	}

	/** A way that starts at a place (a dock, a station, a ring) and needs nothing first. */
	static boolean ridesFrom(PrepPlan p)
	{
		return p != null && p.hasTransport() && p.getRecommendedTransport().getTile() != null && !p.getRecommendedTransport().needsPreparation();
	}

	/** The arrow goes to the first stop of the recommended way; false where it has none. */
	boolean leadToTransport()
	{
		NavTarget n = plugin.snapshot.prep.getRecommendedTransport().navTarget(plugin.target == null ? null : plugin.target.getStepId());
		if (n == null || !plugin.config.autoNavigation())
		{
			return false;
		}
		plugin.guideMessage = null;
		applyNav(n);
		plugin.snapshot.navViaTransport = true;
		updateHud();
		return true;
	}

	/** The app's walk to the arrow's place; null and a question to the app where there is none yet or the player left it. */
	private int[][] realWalk(WorldPoint at)
	{
		WorldPoint nav = plugin.server == null || !plugin.config.walkLine() || plugin.config.useShortestPath() && shortestPathActive() ? null : navTarget();
		if (nav == null || !WalkLine.fits(at.getX(), at.getY(), at.getPlane(), nav.getX(), nav.getY(), nav.getPlane()))
		{
			return null;
		}
		if (walk != null && walk.getBends() != null && walk.leadsTo(nav.getX(), nav.getY())
			&& (QuestWay.next(walk.getBends(), at.getX(), at.getY(), 0) != null || walk.end(at.getX(), at.getY()) != null))
		{
			return walk.getBends();
		}
		if (!nav.equals(walkAskedTo) || walkAskedFrom.distanceTo2D(at) >= WalkLine.ASK_AGAIN)
		{
			walkAskedTo = nav;
			walkAskedFrom = at;
			plugin.server.walkWanted(new int[] {at.getX(), at.getY(), at.getPlane()}, new int[] {nav.getX(), nav.getY(), nav.getPlane()},
				plugin.client.getLocalPlayer().getCombatLevel());
		}
		return null;
	}

	/** Monsters that attack on the way and that no way around avoids ("On the way: White wolf (level 25)"); null once they are behind. */
	private String foesAhead()
	{
		Player me = plugin.client.getLocalPlayer();
		WorldPoint nav = walk == null || walk.getFoes() == null || me == null || !plugin.config.dangerRadar() ? null : navTarget();
		return nav == null || !walk.leadsTo(nav.getX(), nav.getY()) || !walk.foesAhead(me.getWorldLocation()) ? null : "On the way: " + walk.getFoes();
	}

	/** The way of the card's line near the player, tile by tile (null breaks it), and its next bend. Counted when the tile or the line changes. */
	void followWay()
	{
		TargetStages.StageLine l = cardLine();
		marks = l == null ? java.util.Collections.emptyList() : ActiveTarget.nonNull(l.getMarks());
		lineButtons = l == null ? java.util.Collections.emptyList() : ActiveTarget.nonNull(l.getButtons());
		puzzle = l == null ? null : l.getPuzzle();
		windowMoved = true;
		NavTarget n = plugin.navTarget;
		Player me = plugin.client.getLocalPlayer();
		int[][] way = l == null || n == null || me == null || !l.hasPoint() || l.getX() != n.getX() || l.getY() != n.getY() ? null : l.getWay();
		if (way == null && me != null)
		{
			way = realWalk(me.getWorldLocation());
		}
		WorldPoint at = way == null ? null : me.getWorldLocation();
		int[] to = way == null ? null : QuestWay.next(way, at.getX(), at.getY(), at.getPlane());
		if (to == null && way != null && walk != null && way == walk.getBends())
		{
			to = walk.end(at.getX(), at.getY());
		}
		WorldPoint before = bend;
		bend = to == null ? null : new WorldPoint(to[0], to[1], to[2]);
		if (!Objects.equals(before, bend))
		{
			updateNavigation();
		}
		if (way == null)
		{
			wayTiles = java.util.Collections.emptyList();
			return;
		}
		List<LocalPoint> tiles = new ArrayList<>();
		for (int[] t : QuestWay.tiles(way, at.getX(), at.getY(), at.getPlane(), WAY_DRAWN))
		{
			tiles.add(t == null ? null : LocalPoint.fromWorld(plugin.client.getTopLevelWorldView(), t[0], t[1]));
		}
		wayTiles = tiles;
	}

	/**
	 * The current path point: the temporary target, otherwise the next waypoint or the step's point.
	 * null means nowhere to go or the route is done.
	 */
	private WorldPoint navTarget()
	{
		WorldPoint base;
		if (plugin.navTarget != null)
		{
			base = new WorldPoint(plugin.navTarget.getX(), plugin.navTarget.getY(), plugin.navTarget.getPlane());
		}
		else
		{
			ActiveTarget.WorldPointDto p = stepPoint();
			base = p == null ? null : new WorldPoint(p.getX(), p.getY(), p.getPlane());
		}
		return throughPortal(base);
	}

	/**
	 * A target in another layer than the player (a dungeon from the surface, the surface from a dungeon) is reached through a way in or out: the arrow
	 * points at that way (the hole on the beach for Chief Tess, 2026-10-17), not at coordinates the player's map does not have. A target on another floor:
	 * the staircase or ladder. No way known: the target.
	 */
	private WorldPoint throughPortal(WorldPoint base)
	{
		Player me = plugin.client.getLocalPlayer();
		if (base == null || me == null || plugin.client.getGameState() != GameState.LOGGED_IN)
		{
			portalFor = null;
			setPortal(null);
			return base;
		}
		WorldPoint pos = me.getWorldLocation();
		// The arrow asks every frame: the pick is only redone when the target or the player's tile changed.
		if (base.equals(portalFor) && pos.equals(portalFrom))
		{
			Portals.Portal same = plugin.portalShown;
			return same == null ? base : new WorldPoint(same.getX(), same.getY(), same.getPlane());
		}
		portalFor = base;
		portalFrom = pos;
		// The world's ways do not lead into a story area; its quest may name the entrance.
		Portals.Portal p = Navigation.isInstanced(base.getX(), base.getY()) ? null : Navigation.layer(pos.getY()) != Navigation.layer(base.getY()) ? Portals.pick(pos.getX(), pos.getY(), base.getX(), base.getY())
			// Another floor of the same place: the staircase or ladder, not "a floor up" with nothing to climb.
			: base.equals(otherCave) ? Portals.wayOut(pos.getX(), pos.getY(), base.getX(), base.getY())
			: pos.getPlane() != base.getPlane() ? Portals.pickFloor(pos.getX(), pos.getY(), pos.getPlane(), base.getX(), base.getY(), base.getPlane()) : null;
		if (p == null && !Navigation.isInstanced(base.getX(), base.getY()))
		{
			p = Portals.back(cameIn, pos.getX(), pos.getY(), base.getX(), base.getY(), base.getPlane());
		}
		p = questEntrance(pos, base, p);
		setPortal(p);
		return p == null ? base : new WorldPoint(p.getX(), p.getY(), p.getPlane());
	}

	/** The quest's own entrance for a player on the surface; a target the player chose keeps the known way. */
	private Portals.Portal questEntrance(WorldPoint pos, WorldPoint base, Portals.Portal known)
	{
		TargetStages.Stage st = PluginQuests.stageOf(plugin.target);
		if (st == null || Navigation.layer(pos.getY()) != 0 || Navigation.layer(base.getY()) == 0 || plugin.navTarget != null && !plugin.quests.navSticky
			|| plugin.client.getTopLevelWorldView().isInstance())
		{
			return known;
		}
		Integer value = plugin.quests.stageValue(st);
		return value == null ? known
			: Portals.entrance(st.getStages(), st.indexFor(value), plugin.quests.stageTracker.cursor(), base.getX(), base.getY(), base.getPlane(), known);
	}

	/** Where the player came into this area, x, y, plane; null when unknown (login). Set each tick. */
	int[] cameIn;
	/** A target in another cave than the player's, as the app answered. Forgotten with the next ladder or tunnel. */
	WorldPoint otherCave;
	/** The place no walk leads to, for which the arrow went to the dock. */
	WorldPoint shipped;

	/** The target and the player's tile the last way was picked for. */
	private WorldPoint portalFor;

	private WorldPoint portalFrom;

	private void setPortal(Portals.Portal p)
	{
		Portals.Portal before = plugin.portalShown;
		plugin.portalShown = p;
		if (!Objects.equals(before, p))
		{
			plugin.debug.tel("portal", "label", p == null ? null : p.label(), "at", p == null ? null : new int[] {p.getX(), p.getY(), p.getPlane()}, "id", p == null ? null : p.getId());
			plugin.clientThread.invokeLater(plugin.highlights::rescan);
		}
	}

	/** Quest Helper's step as a via, or null (see QhVia). Client thread: the NPC and object names come from the game's definitions. */
	QhVia.Via currentVia(ActiveTarget t, TargetStages.StageLine line)
	{
		String leaf = plugin.qhLeaf;
		if (t == null || leaf == null || !plugin.config.qhMachine())
		{
			return null;
		}
		QhSteps.Tile tile = QhSteps.tile(t.getStepId(), leaf);
		if (tile == null)
		{
			return null;
		}
		String name = null;
		if (tile.getId() > 0 && tile.isNpc())
		{
			name = npcDefNames.computeIfAbsent(tile.getId(), id ->
			{
				NPCComposition c = plugin.client.getNpcDefinition(id);
				return c == null ? "" : c.getName();
			});
		}
		else if (tile.getId() > 0 && tile.isObject())
		{
			name = objDefNames.computeIfAbsent(tile.getId(), id ->
			{
				ObjectComposition c = plugin.client.getObjectDefinition(id);
				return c == null ? "" : c.getName();
			});
		}
		return QhVia.of(leaf, tile, line, name, properWordsOf(t));
	}

	private String properStep;

	private final Set<String> properWords = new HashSet<>();

	/** The names in the step's own lines (Tess, Colin, Gnocci): they keep their capital in a via label. */
	private Set<String> properWordsOf(ActiveTarget t)
	{
		if (!Objects.equals(properStep, t.getStepId()))
		{
			properStep = t.getStepId();
			properWords.clear();
			QhVia.properWords(t.getTitle(), properWords);
			TargetStages.Stage st = PluginQuests.stageOf(t);
			if (st != null && st.getStages() != null)
			{
				for (TargetStages.StageStep e : st.getStages())
				{
					for (TargetStages.StageLine l : e.getSteps())
					{
						QhVia.properWords(l.getT(), properWords);
					}
				}
			}
		}
		return properWords;
	}

	static NavTarget navToVia(ActiveTarget t, QhVia.Via via)
	{
		NavTarget n = new NavTarget();
		n.setLabel(via.getLabel());
		n.setX(via.getX());
		n.setY(via.getY());
		n.setPlane(via.getPlane());
		n.setStepId(t.getStepId());
		return n.prepare() == null ? n : null;
	}

	/** The step's point without a temporary target: the current waypoint or the step's point. null means no step or the route is done. */
	private ActiveTarget.WorldPointDto stepPoint()
	{
		if (plugin.target == null)
		{
			return null;
		}
		return plugin.breadcrumbs != null ? plugin.breadcrumbs.current() : plugin.target.getWorldPoint();
	}

	/**
	 * The game arrow and Shortest Path point to the current path point. Called when the target, point or settings change,
	 * but not every frame: Shortest Path computes the path itself, once per target.
	 */
	void updateNavigation()
	{
		WorldPoint nav = navTarget();
		boolean loggedIn = plugin.client.getGameState() == GameState.LOGGED_IN;
		// The arrow: do not touch someone else's (for example a quest one), only our own.
		if (nav == null || !plugin.config.hintArrow() || !loggedIn)
		{
			if (plugin.arrowSet)
			{
				plugin.client.clearHintArrow();
				plugin.arrowSet = false;
			}
		}
		else
		{
			plugin.client.setHintArrow(bend == null ? nav : bend);
			plugin.arrowSet = true;
		}

		boolean instanced = nav != null && Navigation.isInstanced(nav.getX(), nav.getY());
		setMapPoint(loggedIn && plugin.config.worldMapMarker() && !instanced ? nav : null, navLabel());

		boolean spActive = shortestPathActive();
		if (plugin.server != null)
		{
			plugin.server.setShortestPath(spActive);
		}
		// Shortest Path knows no traps and no guards: along a drawn way it would lead through them.
		if (nav != null && loggedIn && spActive && plugin.config.useShortestPath() && !instanced && bend == null)
		{
			if (!nav.equals(plugin.pathSent))
			{
				Map<String, Object> data = new HashMap<>();
				data.put("target", nav);
				plugin.eventBus.post(new PluginMessage(SHORTEST_PATH_NS, "path", data));
				plugin.pathSent = nav;
			}
		}
		else if (plugin.pathSent != null)
		{
			// Clear only our own path: if the player set the target in Shortest Path themselves, we did not send it and do not touch it.
			plugin.eventBus.post(new PluginMessage(SHORTEST_PATH_NS, "clear"));
			plugin.pathSent = null;
		}
	}

	/** The label of the current target for the map marker: the temporary target, a route point, the step's point or the step's name. */
	private String navLabel()
	{
		if (plugin.navTarget != null)
		{
			return plugin.navTarget.getLabel();
		}
		if (plugin.target == null)
		{
			return null;
		}
		// The same point as the arrow (stepPoint), so the marker's label does not diverge from its place.
		ActiveTarget.WorldPointDto p = stepPoint();
		if (p != null && p.getLabel() != null && !p.getLabel().isEmpty())
		{
			return p.getLabel();
		}
		return plugin.target.getGoal() != null && !plugin.target.getGoal().isEmpty() ? plugin.target.getGoal() : plugin.target.getTitle();
	}

	/** The marker on the game's world map: just ours; other markers (Shortest Path, quests) are not touched. */
	void setMapPoint(WorldPoint at, String label)
	{
		String tooltip = at == null ? null : "OSRS Path: " + (label == null ? "the arrow points here" : label);
		if (mapPoint != null && at != null && at.equals(mapPoint.getWorldPoint()) && tooltip.equals(mapPoint.getTooltip()))
		{
			return;
		}
		if (mapPoint != null)
		{
			plugin.worldMapPointManager.remove(mapPoint);
			mapPoint = null;
		}
		if (at != null)
		{
			mapPoint = WorldMapPoint.builder().worldPoint(at).image(OsrsPathPanel.mapIcon()).tooltip(tooltip)
				.snapToEdge(true).jumpOnClick(true).name("OSRS Path").build();
			plugin.worldMapPointManager.add(mapPoint);
		}
	}

	private boolean shortestPathActive()
	{
		if (!plugin.shortestPathLooked)
		{
			shortestPath = plugin.pluginManager.getPlugins().stream()
				.filter(p -> SHORTEST_PATH_CLASS.equals(p.getClass().getName()))
				.findFirst().orElse(null);
			plugin.shortestPathLooked = true;
		}
		return shortestPath != null && plugin.pluginManager.isPluginActive(shortestPath);
	}

	void updateHud()
	{
		plugin.quests.refreshGuide();
		boolean dangerShown = SmartView.dangerVisible(plugin.config.smartOverlays(), plugin.danger.getLevel());
		GearHint h = plugin.gearHint;
		// The gear advice only while we are not going to buy (then the heading is "Buy ..." anyway).
		String upgrade = plugin.navTarget == null && h != null && h.getText() != null && plugin.config.upgradeRouter() ? h.getText() : null;
		if (plugin.target == null && plugin.navTarget == null && !dangerShown && upgrade == null && plugin.snapshot.fundingLine() == null)
		{
			plugin.snapshot.fundingShown = null;
			plugin.hud = null;
			rebuildCard();
			return;
		}
		String stepTitle = plugin.target == null ? null : "[" + plugin.target.getStepId() + "] " + (plugin.target.getTitle() == null ? "" : plugin.target.getTitle());
		String title;
		String goal;
		if (plugin.navTarget != null)
		{
			// A temporary target over the step: it goes first, the step is a line below so it does not get lost.
			title = heading(plugin.navTarget);
			goal = stepTitle == null ? null : "Then: step " + stepTitle;
		}
		else if (plugin.target != null)
		{
			title = stepTitle;
			goal = plugin.target.getGoal();
			if (plugin.breadcrumbs != null)
			{
				ActiveTarget.WorldPointDto c = plugin.breadcrumbs.current();
				goal = c == null
					? "Route complete" + (goal != null ? " · " + goal : "")
					: "Point " + (plugin.breadcrumbs.index() + 1) + "/" + plugin.breadcrumbs.size() + (c.getLabel() != null ? ": " + c.getLabel() : "");
			}
		}
		else
		{
			title = "OSRS Path";
			goal = null;
		}
		String distance = null;
		int tiles = -1;
		WorldPoint nav = navTarget();
		Player me = plugin.client.getLocalPlayer();
		if (nav != null && me != null && plugin.client.getGameState() == GameState.LOGGED_IN)
		{
			WorldPoint pos = me.getWorldLocation();
			Navigation.Readout r = Navigation.readout(pos.getX(), pos.getY(), pos.getPlane(), nav.getX(), nav.getY(), nav.getPlane(), plugin.near, plugin.client.getCameraYawTarget());
			plugin.near = r.isNear();
			String here = plugin.near && plugin.quests.run != null ? plugin.quests.run.titleAt(plugin.navTarget) : null;
			title = here == null ? title : here;
			distance = r.getText();
			tiles = r.getTiles();
			// The card counts the walk around the river, not the line across it.
			int left = tiles < 0 || plugin.near || walk == null || walk.getBends() == null || !walk.leadsTo(nav.getX(), nav.getY()) ? -1 : QuestWay.left(walk.getBends(), pos.getX(), pos.getY(), pos.getPlane());
			if (left > tiles)
			{
				distance = distance.replace("~" + Navigation.tiles(tiles), "~" + Navigation.tiles(left));
				tiles = left;
			}
			// Where the arrow goes when it is not the line's own place: a way in or out, or Quest Helper's step (a ladder, a hole).
			Portals.Portal portal = plugin.portalShown;
			QhVia.Via via = plugin.stageVia;
			if (portal != null)
			{
				distance = portal.label() + " · " + distance;
			}
			else if (via != null && plugin.quests.navSticky && plugin.navTarget != null && plugin.navTarget.getX() == via.getX() && plugin.navTarget.getY() == via.getY())
			{
				String shown = via.getLabel().length() > 34 ? via.getLabel().substring(0, 33) + "…" : via.getLabel();
				distance = shown + " · " + distance;
			}
		}
		String bag = null;
		if (!plugin.checklist.getRows().isEmpty())
		{
			bag = plugin.checklist.isReady()
				? "Bag ready to leave"
				: Checklist.hudLine(plugin.checklist);
		}
		String pace = null;
		boolean paceGood = false;
		if (plugin.pacing != null && plugin.pacing.hasXp() && plugin.config.hudPacing())
		{
			PacingTracker.Snapshot s = plugin.pacing.snapshot();
			pace = plugin.pacing.hudLine(s);
			paceGood = s.isAlmost() || s.isDone();
		}
		String dangerText = dangerShown ? plugin.danger.getZone().hudText() : foesAhead();
		boolean inside = plugin.danger.getLevel() == DangerRadar.Level.INSIDE;
		int hp = plugin.client.getGameState() == GameState.LOGGED_IN ? plugin.client.getBoostedSkillLevel(Skill.HITPOINTS) : 0;
		int hpMax = plugin.client.getGameState() == GameState.LOGGED_IN ? plugin.client.getRealSkillLevel(Skill.HITPOINTS) : 0;
		// A stage line may name its own attacker (the Ancient Guardian on the last line of Below Ice Mountain): its hit counts while that line is
		// current and the step's general figure is not warned about the whole quest.
		Integer lineHit = currentLineMaxHit();
		Integer hit = lineHit != null ? lineHit : plugin.target == null ? null : plugin.target.getMaxHit();
		String health = plugin.config.hudHealth() && plugin.target != null ? healthLine(hp, hpMax, hit) : null;
		boolean critical = health != null && hit != null && hp <= hit;
		String chip = transportChip(plugin.snapshot.prep, plugin.navTarget != null, plugin.snapshot.navViaTransport);
		// The funding plan's line takes the chip slot while its arrow is not on screen (then the heading already says the same).
		String raising = plugin.snapshot.fundingLine();
		plugin.snapshot.fundingShown = raising;
		if (raising != null && !(plugin.navTarget != null && FundingHint.isArrow(plugin.navTarget.getLabel())))
		{
			chip = raising;
		}
		if (bagArrow.getFull() != null && bagArrow.getFull().getX() == null)
		{
			chip = "Bag full: " + bagArrow.getFull().getLabel();
		}
		Preflight.Block pb = plugin.quests.preBlock;
		String missing = pb != null && me != null && plugin.client.getGameState() == GameState.LOGGED_IN
			&& pb.near(me.getWorldLocation().getX(), me.getWorldLocation().getY(), me.getWorldLocation().getPlane()) ? pb.chip() : null;
		boolean training = pace != null && trainingNow();
		// Training on a step with food: the bag's food and about how many kills it lasts; nearly out, an alert.
		Checklist.Row food = training ? TrainingFood.foodRow(plugin.checklist.getRows()) : null;
		String foodLine = food == null ? null : TrainingFood.line(food.getName(), food.getHave(), food.getHeals(), plugin.pacing.getPacing().getFoodHpPerKill());
		plugin.hud = new Hud.State(title, goal, distance, plugin.near, bag, plugin.checklist.isReady(), dangerText, inside, pace, paceGood, upgrade,
			health, critical, chip != null ? chip : plugin.navTarget == null ? useLine(plugin.target, ItemCounts.sum(plugin.carried, plugin.noted)) : null, tiles, missing,
			training ? plugin.pacing.progress() : null, training, foodLine, food != null && TrainingFood.low(food.getHave()));
		rebuildCard();
	}

	/**
	 * The in-game guide's card from one snapshot: the guide view, the per-tick state, the pace and the plan as they are now (client thread). Called whenever
	 * either the view or the state changes, so the card never mixes a new instruction with old figures.
	 */
	void rebuildCard()
	{
		StepGuide.View v = plugin.guideView;
		Hud.State s = plugin.hud;
		NavTarget n = plugin.navTarget;
		boolean loggedIn = plugin.client.getGameState() == GameState.LOGGED_IN;
		// A temporary target the step does not lead to by itself: a place the player chose, a purchase, a stop on the way. The funding plan's arrow is the
		// funding plan's own line, and a stage's arrow is the stage's.
		String detour = null;
		if (n != null && !FundingHint.isArrow(n.getLabel()) && (v == null || v.getTitle() == null || v.getDetour() != null))
		{
			detour = n.isPurchase() ? heading(n) : "Go to " + n.getLabel();
		}
		FundingHint f = plugin.snapshot.funding;
		Player me = plugin.client.getLocalPlayer();
		HudModel.Funding fund = f == null || plugin.snapshot.fundingLine() == null ? null
			: new HudModel.Funding(f.getBrief() != null && !f.getBrief().trim().isEmpty() ? f.getBrief() : f.getAction(), f.getProgress(), f.isEstimated());
		boolean bankOpen = InventoryCheckOverlay.visible(plugin.client.getWidget(InterfaceID.Bankmain.ITEMS_CONTAINER));
		PacingSet p = plugin.pacing;
		fightRows = fightRows();
		runRows = runRows();
		HudModel.Input in = new HudModel.Input(v, s, hudPace(),
			detour, n != null && n.isPurchase(), fund, n == null ? useLine(plugin.target, ItemCounts.sum(plugin.carried, plugin.noted)) : null,
			loggedIn && me != null ? plugin.quests.preBlock : null, bankOpen, p != null && p.started(), plugin.bankFromSave,
			loggedIn && plugin.bank == null && plugin.bankLoadTicks < OsrsPathBridgePlugin.BANK_LOAD_TICKS, plugin.snapshot.decisionTitle,
			fightRows, runRows, plugin.snapshot.first(), plugin.snapshot.after,
			plugin.target == null || plugin.target.getGuide() == null ? java.util.Collections.emptyList() : ActiveTarget.nonNull(plugin.target.getGuide().getNotes()));
		plugin.hudCard = HudModel.build(in);
		followWay();
	}

	/** The fights of the line on the card. */
	List<TargetStages.Fight> fights()
	{
		TargetStages.StageLine l = cardLine();
		return l == null ? java.util.Collections.emptyList() : ActiveTarget.nonNull(l.getF());
	}

	/** The quest line on the card; null for none. */
	private TargetStages.StageLine cardLine()
	{
		StepGuide.StageView st = plugin.guideView == null ? null : plugin.guideView.getStage();
		return st == null || st.isFinished() || st.getSteps() == null || st.getSteps().isEmpty() ? null
			: st.getSteps().get(Math.max(0, Math.min(st.getCursor(), st.getSteps().size() - 1)));
	}

	/** "Protect from Magic" as the game's prayer; null for a sentence about two of them. */
	static Prayer prayer(String name)
	{
		String key = name.toUpperCase(Locale.ROOT).replace(' ', '_');
		return java.util.Arrays.stream(Prayer.values()).filter(p -> p.name().equals(key)).findFirst().orElse(null);
	}

	private List<HudModel.Line> fightRows()
	{
		Map<String, Boolean> prayers = new HashMap<>();
		for (TargetStages.Fight f : fights())
		{
			for (String name : ActiveTarget.nonNull(f.getPray()))
			{
				Prayer p = prayer(name);
				if (p != null)
				{
					prayers.put(name, plugin.client.getVarbitValue(p.getVarbit()) == 1);
				}
			}
		}
		return FightRows.rows(fights(), plugin.carried, plugin.quests.worn, prayers);
	}

	private List<HudModel.Line> runRows()
	{
		return RunHint.lines(plugin.snapshot.runs(), System.currentTimeMillis());
	}

	/** Nothing else redraws the card when a player standing still turns a prayer on, or a run's minute passes. */
	void refreshRows()
	{
		long minute = System.currentTimeMillis() / 60_000;
		boolean passed = minute != shownMinute && !runRows.isEmpty();
		shownMinute = minute;
		if ((!fightRows.isEmpty() && !fightRows.equals(fightRows())) || (passed && !runRows.equals(runRows())))
		{
			rebuildCard();
		}
	}

	/** The training pace for the guide: the skill to train now (the next one once the growing one is done), its level, goal, style and time. */
	private HudModel.Pace hudPace()
	{
		PacingSet p = plugin.pacing;
		if (p == null || plugin.target == null || !plugin.config.hudPacing())
		{
			return null;
		}
		TargetNeeds.Pacing pc = p.getPacing();
		String shown = p.getActive();
		PacingTracker.Snapshot snap = p.snapshot();
		boolean switchStyle = false;
		if (snap.isDone() && !p.left().isEmpty())
		{
			// The growing skill reached its goal: the next one in the step's order, and the style to switch to.
			shown = p.left().get(0);
			snap = p.snapshotOf(shown);
			switchStyle = true;
		}
		boolean done = snap.isDone() && p.left().isEmpty();
		List<String> goals = new ArrayList<>();
		for (String skill : pc.skills())
		{
			goals.add(PacingTracker.skillName(skill) + " " + pc.targetLevelOf(skill));
		}
		int level = 0;
		Integer known = plugin.stats.get(shown);
		if (known != null)
		{
			level = known;
		}
		// A real level 1 has 0 XP, as every skill has right after login.
		boolean xp = p.hasXp() || level == 1;
		Long eta = xp ? snap.getEtaSeconds() : null;
		String time = eta == null ? null : PacingTracker.time(eta);
		return new HudModel.Pace(PacingTracker.skillName(shown), level, pc.targetLevelOf(shown), PacingTracker.styleOf(shown), switchStyle,
			xp ? snap.getActionsLeft() : -1, PacingTracker.actionForm(pc.getActionName(), xp ? snap.getActionsLeft() : 2), time, xp && !snap.isEstimated(),
			xp ? p.progressOf(shown) : 0, done, String.join(", ", goals));
	}

	/** Training now on a paced step (2.55.1): its skills grew within {@link PacingSet#TRAINING_MS}, no temporary target, the bank closed. */
	boolean trainingNow()
	{
		PacingSet p = plugin.pacing;
		return p != null && plugin.target != null && plugin.config.hudPacing() && plugin.client.getGameState() == GameState.LOGGED_IN
			&& SmartView.training(p.trainingAt(System.currentTimeMillis()),
				InventoryCheckOverlay.visible(plugin.client.getWidget(InterfaceID.Bankmain.ITEMS_CONTAINER)), plugin.navTarget != null);
	}

	/**
	 * The action chip for the recommended transport ("⚡ Use Chronicle → Champions' Guild"): on the HUD while nothing else leads the arrow, and while the arrow
	 * leads to the transport's own first stop. A purchase stop or another place has its own heading, so the chip stays out of the way there.
	 */
	static String transportChip(PrepPlan plan, boolean navActive, boolean navViaTransport)
	{
		if (plan == null || !plan.hasTransport() || (navActive && !navViaTransport))
		{
			return null;
		}
		return plan.getRecommendedTransport().chipText();
	}

	/**
	 * A jump (a teleport, a ferry, a canoe, a fairy ring) ends a target that was only the way's first stop: from the landing tile the arrow returns to the step
	 * and the app judges the way again. A plain place or shop target stays, because its tile is still the goal.
	 */
	static boolean transportStopOutdated(boolean navViaTransport, boolean jumped)
	{
		return navViaTransport && jumped;
	}

	/**
	 * A "Use X on Y" reminder for the step's first action whose item is already in the bag. null means there are no actions or
	 * the item is not there yet (then it must be obtained first, which the "What you need" list shows).
	 */
	static String useLine(ActiveTarget t, ItemCounts bag)
	{
		if (t == null || t.getUseOn() == null || bag == null)
		{
			return null;
		}
		for (ActiveTarget.UseOn u : t.getUseOn())
		{
			if (bag.count(null, u.getItem()) > 0)
			{
				return "Use " + u.getItem() + " on " + u.getTarget();
			}
		}
		return null;
	}

	/** The max hit named by the stage line the cursor is on; null when the line names none or there is no stage. */
	private Integer currentLineMaxHit()
	{
		TargetStages.Stage st = plugin.target == null ? null : PluginQuests.stageOf(plugin.target);
		List<TargetStages.StageLine> lines = st == null ? null : plugin.debug.currentLines(st);
		if (lines == null || lines.isEmpty())
		{
			return null;
		}
		return lines.get(Math.max(0, Math.min(plugin.quests.stageTracker.cursor(), lines.size() - 1))).getMh();
	}

	/**
	 * A health line: shown when HP is below two max hits of the step's enemy (per the wiki) and the player's
	 * health is known. null means all is well, the hit is unknown or the player is not in the game.
	 */
	static String healthLine(int hp, int hpMax, Integer maxHit)
	{
		// A boss that takes most of the health in one hit: from half a hit missing, not at full health.
		if (maxHit == null || hp <= 0 || hpMax <= 0 || hp >= Math.min(2 * maxHit, hpMax - maxHit / 2))
		{
			return null;
		}
		return hp <= maxHit
			? "HP " + hp + "/" + hpMax + " - EAT NOW! Hits up to " + maxHit
			: "HP " + hp + "/" + hpMax + " - time to eat. Hits up to " + maxHit;
	}
}
