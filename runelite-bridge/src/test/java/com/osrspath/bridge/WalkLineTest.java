package com.osrspath.bridge;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.google.gson.Gson;
import net.runelite.api.coords.WorldPoint;
import org.junit.Test;

public class WalkLineTest
{
	private static WorldPoint at(int x, int y)
	{
		return new WorldPoint(x, y, 0);
	}

	private static WalkLine walk(String way)
	{
		return new Gson().fromJson("{\"to\":{\"x\":3213,\"y\":3424,\"plane\":0},\"way\":\"" + way + "\"}", WalkLine.class);
	}

	@Test
	public void theArrowGoesFromBendToBend()
	{
		WalkLine w = walk("3222,3218,0 3230,3230,0 3213,3424,0");
		assertNull(w.problem());
		assertTrue(w.leadsTo(3213, 3424));
		assertFalse(w.leadsTo(3213, 3425));
		assertArrayEquals("the bend first", new int[] {3230, 3230, 0}, QuestWay.next(w.getBends(), 3223, 3219, 0));
		assertArrayEquals("then the place", new int[] {3213, 3424, 0}, QuestWay.next(w.getBends(), 3230, 3230, 0));
		assertEquals("11 tiles to the bend, 194 from there", 11 + 194, QuestWay.left(w.getBends(), 3223, 3219, 0));
		assertEquals(-1, QuestWay.left(w.getBends(), 3280, 3300, 0));
		assertNull("far from the walk the app is asked again", QuestWay.next(w.getBends(), 3280, 3300, 0));
	}

	@Test
	public void atALadderOnTheWayTheArrowStays()
	{
		WalkLine w = walk("3222,3218,0 3230,3230,0");
		assertNull(w.problem());
		assertNull("not there yet", w.end(3222, 3218, 0));
		assertArrayEquals(new int[] {3230, 3230, 0}, w.end(3229, 3230, 0));
		assertNull("up the ladder the app is asked again", w.end(3229, 3230, 1));
		WalkLine home = walk("3222,3218,0 3213,3424,0");
		assertNull(home.problem());
		assertNull("at the place itself nothing leads on", home.end(3213, 3424, 0));
	}

	@Test
	public void thePassageOnTheWayIsNamedBeforeItAndNotAfterIt()
	{
		WalkLine w = new Gson().fromJson("{\"to\":{\"x\":2900,\"y\":3355,\"plane\":0},\"way\":\"2960,3355,0 2936,3355,0 2934,3355,0 2900,3355,0\","
			+ "\"acts\":[{\"i\":1,\"id\":24222,\"action\":\"Climb-over Crumbling wall\"}]}", WalkLine.class);
		assertNull(w.problem());
		assertNull("far away", passage(w, 2955));
		Portals.Portal wall = passage(w, 2940);
		assertEquals("Next: Climb-over Crumbling wall", wall.label());
		assertTrue(wall.isObject(24222, "Crumbling wall", 2935, 3355, 0, false));
		assertEquals("at the wall itself", wall, passage(w, 2936));
		assertNull("behind it", passage(w, 2933));
	}

	private static Portals.Portal passage(WalkLine w, int x)
	{
		return w.passage(QuestWay.next(w.getBends(), x, 3355, 0), x, 3355);
	}

	@Test
	public void theWarningEndsBehindTheMonsters()
	{
		WalkLine w = new Gson().fromJson("{\"to\":{\"x\":3100,\"y\":3000,\"plane\":0},\"way\":\"3000,3000,0 3100,3000,0\",\"foes\":\"White wolf (level 25)\",\"foesLeft\":40}", WalkLine.class);
		assertNull(w.problem());
		WorldPoint target = at(3100, 3000);
		assertEquals("White wolf (level 25) on the way", w.warning(at(3010, 3000), target));
		assertNull("another target", w.warning(at(3010, 3000), at(3101, 3000)));
		assertNull("behind them", w.warning(at(3065, 3000), target));
		assertNull("off the walk", w.warning(at(3010, 3100), target));
	}

	@Test
	public void noWalkIsAnAnswerToo()
	{
		WalkLine none = walk("");
		assertNull(none.problem());
		assertNull(none.getBends());
		assertFalse(none.isApart());
		assertTrue(new Gson().fromJson("{\"to\":{\"x\":1,\"y\":2,\"plane\":0},\"way\":\"\",\"apart\":true}", WalkLine.class).isApart());
		assertEquals("invalid walk", walk("3222,3218").problem());
		assertEquals("invalid walk", new Gson().fromJson("{\"way\":\"\"}", WalkLine.class).problem());
	}

	@Test
	public void aCaveOnTheWayComesFirst()
	{
		WalkLine w = new Gson().fromJson("{\"to\":{\"x\":3493,\"y\":3480,\"plane\":0},\"way\":\"3253,3420,0 3405,3506,0\",\"cave\":true}", WalkLine.class);
		assertNull(w.problem());
		assertTrue(w.crosses());
		assertEquals("Way down: Climb-down Trapdoor", w.portal(3253, 3420).label());
		assertFalse(walk("3222,3218,0 3230,3230,0").crosses());
		assertEquals("out on the other side of the river", 3423, Portals.pick(3405, 9906, 3493, 3480).getToX());
	}

	@Test
	public void onlyOutdoorsAndNotNextToThePlace()
	{
		assertTrue(WalkLine.fits(3222, 3218, 0, 3213, 3424, 0));
		assertFalse("upstairs", WalkLine.fits(3222, 3218, 1, 3213, 3424, 0));
		assertFalse("a dungeon from outside: its entrance comes first", WalkLine.fits(3222, 3218, 0, 3104, 9571, 0));
		assertTrue("inside a dungeon", WalkLine.fits(3104, 9571, 0, 3117, 9640, 0));
		assertTrue("Cam Torum lies on an upper floor", WalkLine.fits(1439, 9509, 1, 1433, 9632, 1));
		assertTrue("above the player in a cave: the stairs may be far", WalkLine.fits(2747, 5374, 0, 2745, 5370, 1));
		assertFalse("a few steps away", WalkLine.fits(3222, 3218, 0, 3226, 3220, 0));
	}
}
