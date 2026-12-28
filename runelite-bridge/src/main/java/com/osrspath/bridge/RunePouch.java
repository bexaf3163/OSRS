package com.osrspath.bridge;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.function.IntUnaryOperator;
import net.runelite.api.gameval.ItemID;
import net.runelite.api.gameval.VarbitID;

/** The runes of a pouch lie in the game's variables, not in the bag: the plan bought runes the player carries and hid teleports they can cast. */
final class RunePouch
{
	private static final Set<Integer> POUCHES = Set.of(ItemID.BH_RUNE_POUCH, ItemID.BH_RUNE_POUCH_TROUVER, ItemID.DIVINE_RUNE_POUCH, ItemID.DIVINE_RUNE_POUCH_TROUVER);

	private static final int[] TYPES = {VarbitID.RUNE_POUCH_TYPE_1, VarbitID.RUNE_POUCH_TYPE_2, VarbitID.RUNE_POUCH_TYPE_3,
		VarbitID.RUNE_POUCH_TYPE_4, VarbitID.RUNE_POUCH_TYPE_5, VarbitID.RUNE_POUCH_TYPE_6};

	private static final int[] AMOUNTS = {VarbitID.RUNE_POUCH_QUANTITY_1, VarbitID.RUNE_POUCH_QUANTITY_2, VarbitID.RUNE_POUCH_QUANTITY_3,
		VarbitID.RUNE_POUCH_QUANTITY_4, VarbitID.RUNE_POUCH_QUANTITY_5, VarbitID.RUNE_POUCH_QUANTITY_6};

	private RunePouch()
	{
	}

	static boolean is(int itemId)
	{
		return POUCHES.contains(itemId);
	}

	static boolean reads(int varbit)
	{
		return Arrays.stream(TYPES).anyMatch(v -> v == varbit) || Arrays.stream(AMOUNTS).anyMatch(v -> v == varbit);
	}

	/** Rune item to amount; runeOf turns the game's rune number into the item. */
	static Map<Integer, Integer> contents(IntUnaryOperator varbit, IntUnaryOperator runeOf)
	{
		Map<Integer, Integer> out = new LinkedHashMap<>();
		for (int i = 0; i < TYPES.length; i++)
		{
			int type = varbit.applyAsInt(TYPES[i]), amount = varbit.applyAsInt(AMOUNTS[i]);
			if (type > 0 && amount > 0)
			{
				out.merge(runeOf.applyAsInt(type), amount, ItemCounts::add);
			}
		}
		return out;
	}
}
