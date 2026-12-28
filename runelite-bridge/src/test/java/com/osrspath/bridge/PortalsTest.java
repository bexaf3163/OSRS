package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import net.runelite.api.coords.WorldPoint;
import org.junit.Test;

/** The ways in and out on the real table (src/data/generated/portals.json, from the Shortest Path plugin's transports). */
public class PortalsTest
{
	@Test
	public void theTableLoads()
	{
		assertTrue("ways: " + Portals.all().size(), Portals.all().size() > 500);
	}

	/** The Grand Tree and Lumbridge Castle got new stairs; the table still has the old numbers. */
	@Test
	public void renumberedStairsAreKnownByTheirName()
	{
		Portals.Portal up = Portals.floors().stream().filter(p -> p.getX() == 3206 && p.getY() == 3208 && p.getPlane() == 0).findFirst().get();
		assertTrue("the new number", up.isObject(56230, "Staircase", 3204, 3207, 0, false));
		assertFalse("another floor", up.isObject(56231, "Staircase", 3205, 3208, 2, false));
		assertFalse("the north stairs", up.isObject(56230, "Staircase", 3204, 3229, 0, false));
		assertFalse("the same old number far away", up.isObject(up.getId(), "Staircase", 3100, 3267, 0, false));
		assertFalse(up.isObject(1, null, 3206, 3208, 0, false));
	}

	/** The owner, 2026-10-17: "Talk to Chief Tess (Corsair Cove Dungeon)" said only "Target is underground - find the way down". */
	@Test
	public void chiefTessIsReachedThroughTheHoleOnTheBeach()
	{
		Portals.Portal p = Portals.pick(2552, 2846, 2012, 9006);
		assertNotNull(p);
		assertEquals(31791, p.getId());
		assertEquals("Way down: Enter Hole", p.label());
		assertTrue(Math.abs(p.getX() - 2523) <= 2 && Math.abs(p.getY() - 2860) <= 2);
	}

	@Test
	public void outOfTessCaveTheVineLadderLeadsUp()
	{
		Portals.Portal p = Portals.pick(2012, 9004, 2504, 2840);
		assertNotNull(p);
		assertEquals(31790, p.getId());
		assertTrue(p.label().startsWith("Way up"));
	}

	@Test
	public void theWizardsTowerBasementIsTheTowerLadder()
	{
		Portals.Portal p = Portals.pick(3222, 3218, 3104, 9571);
		assertNotNull(p);
		assertEquals(2147, p.getId());
	}

	/** No table knows every story cave: the player leaves where they came in. */
	@Test
	public void outOfAnUnknownAreaIsWhereThePlayerCameIn()
	{
		int[] surface = {3222, 3218, 0};
		int[] inside = {1904, 4660, 0};
		assertTrue(Portals.arrived(surface, inside[0], inside[1]));
		assertFalse("a walk is no arrival", Portals.arrived(inside, 1906, 4662));
		assertFalse("a login is no arrival", Portals.arrived(null, 1906, 4662));
		Portals.Portal p = Portals.back(inside, 1910, 4670, 3222, 3218, 0);
		assertEquals(1904, p.getX());
		assertEquals("Way out: Where you came in", p.label());
		assertNull("on the surface", Portals.back(surface, 3230, 3220, 1904, 4660, 0));
		assertNull("far from it", Portals.back(inside, 2100, 4670, 3222, 3218, 0));
	}

	/** Two ways in a row: the Motherlode Mine opens from the Dwarven Mine, as in portals.test.ts. */
	@Test
	public void theMotherlodeMineIsThroughTheDwarvenMine()
	{
		assertEquals(16664, Portals.pick(3017, 3356, 3744, 5664).getId());
		assertEquals(26654, Portals.pick(3058, 9776, 3744, 5664).getId());
		assertEquals(26655, Portals.pick(3728, 5692, 3017, 3356).getId());
	}

	@Test
	public void theAirAltarIsThroughItsRuins()
	{
		assertEquals("Way in: Enter Mysterious ruins", Portals.pick(3017, 3356, 2843, 4833).label());
	}

	@Test
	public void theHillGiantsAreThroughTheEdgevilleTrapdoor()
	{
		Portals.Portal p = Portals.pick(3094, 3480, 3111, 9838);
		assertNotNull(p);
		assertTrue("near the trapdoor north of Edgeville: " + p, Math.abs(p.getX() - 3096) <= 6 && Math.abs(p.getY() - 3468) <= 6);
	}

	@Test
	public void theStrongholdOfSecurityIsASeparateAreaEnteredFromTheBarbarianVillage()
	{
		Portals.Portal p = Portals.pick(3081, 3430, 1876, 5216);
		assertNotNull(p);
		assertTrue(p.label(), p.label().startsWith("Way in"));
		assertTrue("the entrance by Barbarian Village: " + p, Math.abs(p.getX() - 3081) <= 4 && Math.abs(p.getY() - 3421) <= 4);
	}

	@Test
	public void sameLayerNeedsNoWay()
	{
		assertNull(Portals.pick(3222, 3218, 3104, 3162));
		assertNull(Portals.pick(2012, 9004, 2020, 9010));
	}

	@Test
	public void aFreeWayWinsOverOneWithARequirement()
	{
		List<Portals.Portal> ways = Arrays.asList(
			new Portals.Portal(100, 100, 0, 100, 6600, 0, 1, "Enter Gated", "Quest X"),
			new Portals.Portal(150, 150, 0, 120, 6620, 0, 2, "Enter Free", ""));
		assertEquals(2, Portals.pick(ways, 0, 0, 101, 6601).getId());
		assertEquals("only one with a requirement fits: it is taken", 1, Portals.pick(ways.subList(0, 1), 0, 0, 101, 6601).getId());
	}

	@Test
	public void aWayWhoseFarEndIsFarFromTheTargetIsNotTaken()
	{
		List<Portals.Portal> ways = Arrays.asList(new Portals.Portal(100, 100, 0, 3000, 9000, 0, 1, "Enter Far", ""));
		assertNull(Portals.pick(ways, 0, 0, 100, 6600));
	}

	/** Mourning's End Part II's temple lies 200 tiles from the nearest known area: its own quest names the entrance. */
	@Test
	public void anUnknownAreaIsEnteredWhereTheQuestSays()
	{
		assertNull(Portals.pick(3222, 3218, 1900, 4640));
		TargetStages.StageStep first = new TargetStages.StageStep();
		first.setSteps(Arrays.asList(line(2551, 3322), line(2032, 4636)));
		TargetStages.StageStep second = new TargetStages.StageStep();
		second.setSteps(Arrays.asList(line(1900, 4640), line(2600, 3300)));
		List<TargetStages.StageStep> stages = Arrays.asList(first, second);
		Portals.Portal p = Portals.entrance(stages, 1, 0, 1900, 4640, 0, null);
		assertEquals(2551, p.getX());
		assertEquals("Way in", p.label());
		assertNull(Portals.entrance(stages, 0, 0, 1900, 4640, 0, null));
		// A known way far from the target loses only to a line that names an entrance, and one beside it to none.
		Portals.Portal far = new Portals.Portal(3000, 3000, 0, 1860, 4640, 0, 1, "Enter Cave", ""), beside = new Portals.Portal(3000, 3000, 0, 1905, 4640, 0, 1, "Enter Cave", "");
		first.getSteps().get(0).setT("Talk to Arianwyn.");
		assertEquals(far, Portals.entrance(stages, 1, 0, 1900, 4640, 0, far));
		first.getSteps().get(0).setT("Enter the Mourner HQ basement.");
		assertEquals(2551, Portals.entrance(stages, 1, 0, 1900, 4640, 0, far).getX());
		assertEquals(beside, Portals.entrance(stages, 1, 0, 1900, 4640, 0, beside));
	}

	private static TargetStages.StageLine line(int x, int y)
	{
		TargetStages.StageLine l = new TargetStages.StageLine();
		l.setX(x);
		l.setY(y);
		l.setPlane(0);
		return l;
	}

	/** "A floor up" with nothing to climb: the staircase that comes out next to the target (Lumbridge Castle's bank floor from the courtyard). */
	@Test
	public void aFloorUpIsReachedByTheStairsOfTheTargetsBuilding()
	{
		Portals.Portal p = Portals.pickFloor(3222, 3218, 0, 3208, 3220, 2);
		assertNotNull(p);
		assertTrue(p.label(), p.label().startsWith("Way up"));
		assertTrue("Lumbridge Castle stairs: " + p, Math.abs(p.getX() - 3205) <= 6 && p.getY() >= 3205 && p.getY() <= 3232);
	}

	@Test
	public void goingDownTakesTheStairsOfTheBuildingThePlayerIsIn()
	{
		// Upstairs in Lumbridge Castle (bank floor), the target on the ground far away: the castle's own stairs, not some staircase near the target.
		Portals.Portal p = Portals.pickFloor(3208, 3220, 2, 3093, 3243, 0);
		assertNotNull(p);
		assertTrue("Lumbridge Castle stairs (north or south): " + p, Math.abs(p.getX() - 3205) <= 6 && p.getY() >= 3205 && p.getY() <= 3232);
		assertTrue(p.label().startsWith("Way down"));
	}

	@Test
	public void theSameFloorNeedsNoStairs()
	{
		assertNull(Portals.pickFloor(3222, 3218, 0, 3208, 3220, 0));
		assertNull("another layer is a way, not a staircase", Portals.pickFloor(3222, 3218, 0, 3104, 9571, 0));
	}

	@Test
	public void aCaveIsEnteredWhereItsWalkStarts()
	{
		// Straight above lies another hole: the Ravine under the desert, the Underground Pass, the Dorgeshuun mine.
		int[][] rows = {{3364, 9589, 3371, 3129}, {2369, 9720, 2433, 3312}, {3319, 9615, 3210, 3216}, {3087, 9936, 3096, 3468}};
		for (int[] r : rows)
		{
			Portals.Portal p = Portals.pick(3222, 3218, r[0], r[1]);
			assertEquals(r[0] + "," + r[1], r[2] + "," + r[3], p.getX() + "," + p.getY());
		}
	}

	@Test
	public void anotherCaveStartsWithTheWayOut()
	{
		// From the Varrock Sewers to Edgeville Dungeon: up the sewer ladder, not through the rock.
		Portals.Portal p = Portals.wayOut(3237, 9858, 3097, 9868);
		assertEquals("Way up: Climb-up Ladder", p.label());
		assertTrue(p.getX() + "," + p.getY(), Math.abs(p.getX() - 3237) <= 3 && Math.abs(p.getY() - 9858) <= 3);
		assertNull("one cave", Portals.wayOut(3237, 9858, 3240, 9866));
		// Edgeville Dungeon has a second ladder, into the Wilderness.
		assertEquals(3468, Portals.pick(3097, 9900, 3050, 3515).getToY());
		assertEquals(3571, Portals.pick(3097, 9960, 3090, 3600).getToY(), 2);
	}

	@Test
	public void theStaircaseLeadsIntoTheRoomOfThePlace()
	{
		// Merlin in Camelot: the stairs beside him end in another room.
		assertEquals(2750, Portals.pickFloor(2758, 3500, 0, 2764, 3503, 1).getX(), 1);
		// Gianne jnr stands 26 tiles from the ladders of the Grand Tree.
		assertEquals(2466, Portals.pickFloor(2465, 3490, 0, 2439, 3502, 1).getX(), 1);
		assertEquals("the second flight", 2, Portals.pickFloor(3206, 3210, 1, 3208, 3220, 2).getToPlane());
	}

	@Test
	public void theWayDownIsWhereThePlayerCameUp()
	{
		// East Varrock: the staircase of the next house is nearer than the one of the room.
		WorldPoint at = new WorldPoint(3219, 3396, 1), to = new WorldPoint(3213, 3424, 0);
		assertEquals(3222, Portals.pickFloor(null, at, to).getX(), 1);
		assertEquals(3230, Portals.pickFloor(new int[] {3230, 3393, 1}, at, to).getX(), 1);
		assertEquals("another floor", 3222, Portals.pickFloor(new int[] {3230, 3393, 2}, at, to).getX(), 1);
	}
}
