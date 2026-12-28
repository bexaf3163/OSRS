package com.osrspath.bridge;

import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import lombok.Data;

/** What a money method clicks, by name (since 2.315.0): the scene outlines it while the method runs. Nothing is clicked for the player. */
@Data
public class Clicks
{
	static final Clicks NONE = new Clicks();

	private List<String> npcs;
	private List<String> objects;
	/** What the work takes from the bag, and what it picks up from the ground (since 2.326.0). */
	private List<String> items;
	private List<String> loot;

	private transient Set<String> npcKeys = Collections.emptySet();
	private transient Set<String> objectKeys = Collections.emptySet();
	private transient Set<String> itemKeys = Collections.emptySet();
	private transient Set<String> lootKeys = Collections.emptySet();

	String prepare()
	{
		npcKeys = keys(npcs);
		objectKeys = keys(objects);
		itemKeys = keys(items);
		lootKeys = keys(loot);
		return npcKeys == null || objectKeys == null || itemKeys == null || lootKeys == null ? "invalid clicks" : null;
	}

	private static Set<String> keys(List<String> names)
	{
		Set<String> out = new HashSet<>();
		for (String n : ActiveTarget.nonNull(names))
		{
			if (n == null || n.isEmpty() || ActiveTarget.tooLong(n) || out.size() == NavTarget.MAX_NPCS)
			{
				return null;
			}
			out.add(ActiveTarget.nameKey(n));
		}
		return out;
	}
}
