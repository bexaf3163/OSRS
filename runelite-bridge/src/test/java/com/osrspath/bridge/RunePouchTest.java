package com.osrspath.bridge;

import java.util.Map;
import net.runelite.api.gameval.ItemID;
import net.runelite.api.gameval.VarbitID;
import org.junit.Test;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

public class RunePouchTest
{
	@Test
	public void theRunesOfThePouchCount()
	{
		Map<Integer, Integer> vars = Map.of(VarbitID.RUNE_POUCH_TYPE_1, 6, VarbitID.RUNE_POUCH_QUANTITY_1, 250, VarbitID.RUNE_POUCH_TYPE_4, 1,
			VarbitID.RUNE_POUCH_QUANTITY_4, 9, VarbitID.RUNE_POUCH_TYPE_2, 3);
		Map<Integer, Integer> runes = Map.of(6, ItemID.LAWRUNE, 1, ItemID.AIRRUNE, 3, ItemID.EARTHRUNE);
		assertEquals(Map.of(ItemID.LAWRUNE, 250, ItemID.AIRRUNE, 9), RunePouch.contents(v -> vars.getOrDefault(v, 0), runes::get));
		assertTrue(RunePouch.reads(VarbitID.RUNE_POUCH_QUANTITY_4));
		assertFalse(RunePouch.reads(VarbitID.GRAVESTONE_VISIBLE));
	}
}
