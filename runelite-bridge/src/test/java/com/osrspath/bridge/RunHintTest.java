package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.google.gson.Gson;
import com.osrspath.bridge.HudModel.Line;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import net.runelite.api.gameval.VarbitID;
import org.junit.Test;

/** The runs on the Advice tab: ready ones with their buttons, the others with the time left. */
public class RunHintTest
{
	static RunHint run(String json)
	{
		return new Gson().fromJson("{\"id\":\"herb\",\"title\":\"Herb run\",\"crop\":\"Ranarr\",\"every\":80,\"text\":\"About 45,000 gp.\",\"places\":["
			+ "{\"label\":\"Falador\",\"x\":3058,\"y\":3311,\"plane\":0},{\"label\":\"Catherby\",\"x\":2813,\"y\":3463,\"plane\":0}]" + json + "}", RunHint.class);
	}

	@Test
	public void readyRunsComeFirstWithTheirButtons()
	{
		RunHint tree = run(",\"readyAt\":3600001");
		tree.setTitle("Tree run");
		List<Line> lines = RunHint.lines(Arrays.asList(tree, run("")), 1);
		assertEquals(Arrays.asList("Herb run ready: Ranarr", "Planted: start the timer", "Tree run in 60 min: Ranarr"),
			Arrays.asList(lines.get(0).getText(), lines.get(1).getText(), lines.get(2).getText()));
		assertEquals(GuideList.Action.run(1), lines.get(0).getAction());
		assertEquals("Tree run ready: Ranarr", RunHint.lines(Collections.singletonList(tree), 3_600_001).get(0).getText());
	}

	@Test
	public void theArrowGoesOnToThePlacesLeft()
	{
		RunHint r = run("");
		assertEquals("Falador: herb run", r.next(3000, 3300).getLabel());
		assertEquals("Catherby: herb run", r.next(3056, 3310).getLabel());
		assertEquals("1 / 2", RunHint.lines(Collections.singletonList(r), 1).get(0).getRight());
		assertEquals("every place was passed: from the nearest again", "Catherby: herb run", r.next(2813, 3463).getLabel());
	}

	@Test
	public void theLastPlantingStartsTheTimer()
	{
		RunHint r = run("");
		assertFalse("no patch here", r.plant(3200, 3200, 1));
		assertFalse(r.plant(3057, 3310, 1));
		assertEquals("the arrow goes on", "Catherby: herb run", r.next(3057, 3310).getLabel());
		// Sent again by the app, the run keeps what is planted.
		RunHint again = run("");
		again.keep(r);
		assertTrue(again.plant(2813, 3463, 2));
		again.start(2);
		assertEquals(Long.valueOf(80 * 60_000L + 2), again.getReadyAt());
		assertFalse("the next run starts empty", again.plant(2813, 3463, 3));
		assertFalse(again.leftOut(3));
		assertTrue("Falador was left out", again.leftOut(11 * 60_000L));
	}

	private static String bag(RunHint r, Map<Integer, Integer> stored)
	{
		return r.bag(id -> stored.getOrDefault(id, 0)).stream().map(i -> i.count + " " + i.name).collect(Collectors.joining(", "));
	}

	@Test
	public void theBagHoldsWhatThePlacesLeftTake()
	{
		RunHint r = run(",\"each\":[{\"name\":\"Ranarr seed\",\"count\":1},{\"name\":\"Ultracompost\",\"count\":1}],\"tools\":[\"Spade\",\"Magic secateurs\"],\"objects\":[8150]");
		assertNull(RunHint.problem(Collections.singletonList(r)));
		assertEquals("2 Ranarr seed, 2 Ultracompost, 1 Spade, 1 Magic secateurs", bag(r, Collections.emptyMap()));
		assertEquals("the leprechaun's store stays there; its secateurs are plain ones", "2 Ranarr seed, 1 Ultracompost, 1 Magic secateurs",
			bag(r, Map.of(VarbitID.FARMING_TOOLS_SPADE, 1, VarbitID.FARMING_TOOLS_SECATEURS, 1, VarbitID.FARMING_TOOLS_ULTRACOMPOST, 1)));
		r.plant(3057, 3310, 1);
		assertTrue(r.isPlanted(3055, 3308));
		assertFalse(r.isPlanted(2813, 3463));
		assertEquals("1 Ranarr seed, 1 Ultracompost, 1 Spade, 1 Magic secateurs", bag(r, Collections.emptyMap()));
	}

	@Test
	public void theArrowDoesNotReturnToAPlantedPlace()
	{
		RunHint r = run("");
		NavTarget to = r.next(2813, 3460);
		assertTrue(r.leadsTo(to));
		assertNull("an older app", r.titleAt(to));
		r.setHere("harvest, compost, plant");
		assertEquals("Catherby: harvest, compost, plant (Ranarr)", r.titleAt(to));
		to.setLabel("Falador");
		assertFalse("another trip", r.leadsTo(to));
		r.plant(3057, 3310, 1);
		assertEquals("Catherby was passed without a planting", "Catherby: herb run", r.next(3057, 3310).getLabel());
	}

	@Test
	public void onlyItsOwnPatchCounts()
	{
		RunHint r = run("");
		assertTrue(r.isAbout("You plant a ranarr seed in the herb patch."));
		assertFalse(r.isAbout("You plant a marigold seed in the flower patch."));
		assertFalse(r.isAbout("You plant 3 potato seeds in the allotment."));
		assertTrue("a bird house has no words", r.isAbout(null));
		r.setTitle("Tree run");
		assertTrue(r.isAbout("You plant the oak sapling in the tree patch."));
		assertFalse(r.isAbout("You plant the apple sapling in the fruit tree patch."));
	}

	@Test
	public void aBirdHouseCountsWhenItsSeedsGoIn()
	{
		assertTrue(RunHint.seeded(5, 6));
		assertFalse("seen for the first time", RunHint.seeded(0, 6));
		assertFalse("taken down", RunHint.seeded(6, 0));
	}

	@Test
	public void aRunWithoutAPlaceIsRefused()
	{
		RunHint r = run("");
		assertNull(RunHint.problem(Collections.singletonList(r)));
		assertNull(RunHint.problem(null));
		r.setPlaces(Collections.emptyList());
		assertNotNull(RunHint.problem(Collections.singletonList(r)));
	}
}
