package com.osrspath.bridge;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.IntUnaryOperator;
import net.runelite.api.Client;
import net.runelite.api.EnumComposition;
import net.runelite.api.EnumID;
import net.runelite.api.ScriptID;

/** The doses in the bank's potion storage. The bank's list leaves them out, so the plan bought potions the player owns (since 2.325.0). */
final class PotionStorage
{
	private PotionStorage()
	{
	}

	/** Potion item to amount, as the game's own scripts count the doses. Client thread, with the bank open. */
	static Map<Integer, Integer> contents(Client client)
	{
		Map<Integer, Integer> out = new LinkedHashMap<>();
		for (int list : new int[] {EnumID.POTIONSTORE_POTIONS, EnumID.POTIONSTORE_UNFINISHED_POTIONS})
		{
			for (int potion : client.getEnum(list).getIntVals())
			{
				client.runScript(ScriptID.POTIONSTORE_DOSES, potion);
				int doses = client.getIntStack()[0];
				if (doses > 0)
				{
					EnumComposition items = client.getEnum(potion);
					add(out, doses, Arrays.stream(items.getKeys()).max().orElse(1), items::getIntValue);
				}
			}
		}
		return out;
	}

	/** 11 doses are 2 potions of 4 and one of 3. itemOf gives the potion with so many doses. */
	static void add(Map<Integer, Integer> out, int doses, int full, IntUnaryOperator itemOf)
	{
		if (doses >= full)
		{
			out.merge(itemOf.applyAsInt(full), doses / full, ItemCounts::add);
		}
		if (doses % full > 0)
		{
			out.merge(itemOf.applyAsInt(doses % full), 1, ItemCounts::add);
		}
	}
}
