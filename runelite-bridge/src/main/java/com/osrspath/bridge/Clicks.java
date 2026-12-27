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

	private transient Set<String> npcKeys = Collections.emptySet();
	private transient Set<String> objectKeys = Collections.emptySet();

	String prepare()
	{
		npcKeys = keys(npcs);
		objectKeys = keys(objects);
		return npcKeys == null || objectKeys == null ? "invalid clicks" : null;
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
