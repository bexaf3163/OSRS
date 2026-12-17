package com.osrspath.bridge;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

/** Picks are read from the account's varbits in its own order; unknown stays unknown. */
public class VarbitPickTest
{
	private static final VarbitPick DELRITH = VarbitPick.forKey("killDelrithStep");
	private static final VarbitPick MALIGNIUS = VarbitPick.forKey("enterGrotto");

	@Test
	public void theOrderIsTheAccountsOwn()
	{
		assertEquals("Carlem, Aber, Camerinthum, Purchai, Gabindo", DELRITH.words(new int[] {0, 1, 2, 3, 4}, 0));
		assertEquals("Gabindo, Purchai, Aber, Carlem, Camerinthum", DELRITH.words(new int[] {4, 3, 1, 0, 2}, 0));
		assertEquals("Charcoal, Red vine worm, Fat snail", MALIGNIUS.words(new int[] {20, 21, 22}, 1));
	}

	@Test
	public void notToldYetOrBrokenValuesGiveNothing()
	{
		assertNull(DELRITH.words(new int[] {0, 0, 0, 0, 0}, 0));
		assertNull(DELRITH.words(new int[] {1, 5, 0, 0, 0}, 0));
		assertNull(DELRITH.words(new int[] {1, 2}, 0));
		assertNull(DELRITH.words(null, 0));
		assertNull(MALIGNIUS.words(new int[] {20, 21, 22}, 0));
		assertNull(MALIGNIUS.words(new int[] {31, 0, 1}, 1));
	}
}
