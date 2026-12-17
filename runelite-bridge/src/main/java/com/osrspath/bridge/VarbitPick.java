package com.osrspath.bridge;

/**
 * Words a quest picks per account and keeps in varbits, shown on the stage line that needs them. Like Quest Helper, a pick is unknown while
 * its anchor varbit is still 0 or its values repeat or fall outside the list: the game has not told the player yet.
 */
final class VarbitPick
{
	static final VarbitPick[] PICKS = {
		// Delrith's incantation in Demon Slayer: the five words are the same for everyone, the ORDER is random (DELRITH_INCANTATION_1..5)
		new VarbitPick("killDelrithStep", new int[] {2562, 2563, 2564, 2565, 2566}, 0,
			new String[] {"Carlem", "Aber", "Camerinthum", "Purchai", "Gabindo"}, "Say in the dialogue, in this order: "),
		// Fairytale I: Malignius Mortifer names 3 items in a row of this list (Quest Helper MaligniusItem: FAIRY_NATURE_ITEM1..3,
		// trusted once FAIRY_NATURE_ALLITEMS is set)
		new VarbitPick("enterGrotto", new int[] {1804, 1805, 1806}, 2543,
			new String[] {"White berries", "Mort myre pear", "Mort myre stem", "Mort myre fungus", "Nature talisman", "Avantoe", "Irit leaf",
				"Blue dragon scale", "Proboscis", "Jangerberries", "Potato cactus", "Crushed gem", "Snapdragon", "Supercompost", "Volencia moss",
				"Babydragon bones", "Uncut diamond", "Raw cave eel", "Edible seaweed", "Oyster (unopened)", "Charcoal", "Red vine worm", "Fat snail",
				"Red spiders' eggs", "Raw slimy eel", "Grapes", "Uncut ruby", "Jogre bones", "King worm", "Snape grass", "Lime"},
			"Mortifer asked for: "),
	};

	/** The stage line key the pick is shown on. */
	final String key;
	final int[] varbits;
	/** A varbit that stays 0 until the game has told the player the pick, or 0 when there is none. */
	final int anchor;
	final String prefix;
	private final String[] words;

	private VarbitPick(String key, int[] varbits, int anchor, String[] words, String prefix)
	{
		this.key = key;
		this.varbits = varbits;
		this.anchor = anchor;
		this.words = words;
		this.prefix = prefix;
	}

	static VarbitPick forKey(String key)
	{
		for (VarbitPick pick : PICKS)
		{
			if (pick.key.equals(key))
			{
				return pick;
			}
		}
		return null;
	}

	/** "Carlem, Aber, ..." in the account's order, or null while the pick is not known. */
	String words(int[] values, int anchorValue)
	{
		if (values == null || values.length != varbits.length || (anchor != 0 && anchorValue == 0))
		{
			return null;
		}
		StringBuilder sb = new StringBuilder();
		for (int i = 0; i < values.length; i++)
		{
			int v = values[i];
			if (v < 0 || v >= words.length)
			{
				return null;
			}
			for (int j = 0; j < i; j++)
			{
				if (values[j] == v)
				{
					return null;
				}
			}
			sb.append(i == 0 ? "" : ", ").append(words[v]);
		}
		return sb.toString();
	}
}
