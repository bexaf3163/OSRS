package com.osrspath.bridge;

import java.util.Map;
import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class GraveTest
{
	private static final int SWORD = 1, BODY = 2, LEGS = 3, SHARK = 4;
	private final Grave grave = new Grave();

	private void die()
	{
		grave.died(Map.of(SWORD, 1, BODY, 1, LEGS, 1, SHARK, 9), 77);
		grave.changed(10);
		assertFalse("the game is still taking the things", grave.due(11));
		assertTrue(grave.due(12));
		grave.settle(true, Map.of(SWORD, 1));
	}

	@Test
	public void aDeathLeavesWhatIsMissingAfterIt()
	{
		die();
		assertEquals(Map.of(BODY, 1, LEGS, 1, SHARK, 9), grave.items());
		assertEquals(77, grave.since());
		// Another death before the way back adds to the same grave.
		grave.died(Map.of(SWORD, 1), 99);
		grave.settle(true, Map.of());
		assertEquals(Map.of(SWORD, 1, BODY, 1, LEGS, 1, SHARK, 9), grave.items());
	}

	@Test
	public void anEmptiedGraveIsOverAndAnExpiredOneStaysWithDeath()
	{
		die();
		grave.settle(false, Map.of(SWORD, 1));
		assertEquals("Death holds them", 3, grave.items().size());
		// The sharks lay on the ground, not in the grave: they never come back.
		grave.settle(false, Map.of(SWORD, 1, BODY, 1, LEGS, 1));
		assertTrue(grave.items().isEmpty());
	}

	@Test
	public void theOpenGraveCorrectsTheCount()
	{
		die();
		grave.opened(Map.of(BODY, 1));
		assertEquals(Map.of(BODY, 1), grave.items());
		grave.opened(Map.of());
		assertTrue(grave.items().isEmpty());
	}

	@Test
	public void aSafeDeathLeavesNothing()
	{
		grave.died(Map.of(SWORD, 1), 77);
		grave.settle(false, Map.of(SWORD, 1));
		assertTrue(grave.items().isEmpty());
	}
}
