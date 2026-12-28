package com.osrspath.bridge;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import com.google.gson.Gson;
import org.junit.Test;

/** Which items on the ground get a mark. */
public class GroundItemsTest
{
	private static final Gson GSON = new Gson();

	@Test
	public void theLineTheStepTheWorkAndTheArrowEachMarkTheirItem()
	{
		TargetStages.LineHighlight line = new TargetStages.LineHighlight(null, GSON.fromJson("{\"t\":\"Grab an egg.\",\"i\":\"1944\"}", TargetStages.StageLine.class));
		ActiveTarget step = GSON.fromJson("{\"stepId\":\"S1-03\",\"loot\":[\"Big bones\"]}", ActiveTarget.class);
		assertNull(step.prepare());
		Clicks work = GSON.fromJson("{\"loot\":[\"Cowhide\"]}", Clicks.class);
		assertNull(work.prepare());
		NavTarget nav = new NavTarget();
		nav.setItemName("Spade");
		assertTrue(GroundItems.isWanted(1944, "egg", line, null, Clicks.NONE, null));
		assertTrue(GroundItems.isWanted(532, "big bones", TargetStages.LineHighlight.NONE, step, Clicks.NONE, null));
		assertTrue(GroundItems.isWanted(1739, "cowhide", TargetStages.LineHighlight.NONE, null, work, null));
		assertTrue(GroundItems.isWanted(952, "spade", TargetStages.LineHighlight.NONE, null, Clicks.NONE, nav));
		assertFalse("bones of a cow", GroundItems.isWanted(526, "bones", line, step, work, nav));
	}
}
