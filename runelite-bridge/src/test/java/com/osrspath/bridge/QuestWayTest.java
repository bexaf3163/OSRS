package com.osrspath.bridge;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.util.List;
import org.junit.Test;

/** The walk of a quest line: the arrow leads along it, bend by bend. */
public class QuestWayTest
{
	/** East 10, north 10, then a ladder and a second piece. */
	private static final int[][] WAY = QuestWay.parse("3200,3200,0 3210,3200,0 3210,3210,0 | 3300,3300,1 3305,3300,1");

	@Test
	public void theArrowLeadsToTheNextBend()
	{
		assertArrayEquals("at the start", new int[]{3210, 3200, 0}, QuestWay.next(WAY, 3200, 3200, 0));
		assertArrayEquals("a tile off the way", new int[]{3210, 3200, 0}, QuestWay.next(WAY, 3205, 3201, 0));
		assertArrayEquals("on the bend", new int[]{3210, 3210, 0}, QuestWay.next(WAY, 3210, 3200, 0));
		assertArrayEquals("round the bend", new int[]{3210, 3210, 0}, QuestWay.next(WAY, 3210, 3204, 0));
		assertNull("at the end the place itself leads", QuestWay.next(WAY, 3210, 3210, 0));
		assertNull("far from the way", QuestWay.next(WAY, 3240, 3200, 0));
		assertArrayEquals("the piece on the other floor", new int[]{3305, 3300, 1}, QuestWay.next(WAY, 3300, 3300, 1));
	}

	@Test
	public void onlyTheTilesNearThePlayerAreDrawn()
	{
		List<int[]> all = QuestWay.tiles(WAY, 3205, 3205, 0, 25);
		assertEquals("11 tiles east, 10 north, one gap at the ladder", 22, all.size());
		assertNull(all.get(21));
		assertEquals(4, QuestWay.tiles(WAY, 3200, 3200, 0, 3).stream().filter(t -> t != null).count());
		assertTrue(QuestWay.tiles(WAY, 3205, 3205, 2, 25).stream().allMatch(t -> t == null));
	}

	@Test
	public void safespotsTrapsAndButtonsAreRead()
	{
		List<ActiveTarget.GroundTile> m = QuestWay.marks("s2856,9730,0 d2767,2768,0 t2327,9399,0");
		assertEquals("Safespot", m.get(0).getLabel());
		assertEquals("Trap", m.get(1).getLabel());
		assertNull(m.get(2).getLabel());
		assertEquals(9399, m.get(2).getY());
		assertNull(QuestWay.marks("x1,2,0"));
		assertArrayEquals(new int[]{718, 12, 9}, QuestWay.buttons("247.68 718.12.9").get(1));
		assertNull(QuestWay.buttons("247"));
	}

	@Test
	public void aBadTextIsRefused_andEveryWayOfTheAppIsRead()
	{
		assertNull(QuestWay.parse("3200,3200,0"));
		assertNull(QuestWay.parse("3200,3200,9 1,1,1"));
		assertNull(QuestWay.parse("x"));
		int seen = 0;
		for (ActiveStepsTest.Sent s : ActiveStepsTest.all())
		{
			TargetStages.Stage stage = s.target.getGuide() == null ? null : s.target.getGuide().getStage();
			assertNull(s.name, s.target.prepare());
			for (TargetStages.StageStep st : stage == null ? new java.util.ArrayList<TargetStages.StageStep>() : stage.getStages())
			{
				for (TargetStages.StageLine l : st.getSteps())
				{
					seen += l.getWay() == null ? 0 : 1;
					assertTrue(s.name + " " + l.getK(), l.getWay() == null || l.hasPoint());
				}
			}
		}
		assertTrue("the ways of the route: " + seen, seen > 100);
	}
}
