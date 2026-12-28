package com.osrspath.bridge;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * What a death left behind. The game tells that a grave stands, but its contents only once it is opened: until then they are the
 * things held at the death and missing after it. Without them the plan bought the whole kit again while it lay in the grave.
 */
final class Grave
{
	static final String KEY = "grave";

	/** The game takes the things and sets the grave within one tick; the count waits for both. */
	private static final int SETTLE_TICKS = 2;

	/** Held at the death; kept until a grave stands, because the first one ever comes only after a talk with Death. */
	private Map<Integer, Integer> before;

	private long diedAt;

	private Map<Integer, Integer> after = Map.of();

	private Map<Integer, Integer> items = new LinkedHashMap<>();

	private long since;

	private int countAt = -1;

	void died(Map<Integer, Integer> held, long now)
	{
		before = held;
		diedAt = now;
	}

	/** The bag, the worn items or the grave itself changed. */
	void changed(int tick)
	{
		if (before != null || !items.isEmpty())
		{
			countAt = tick + SETTLE_TICKS;
		}
	}

	boolean due(int tick)
	{
		return countAt >= 0 && tick >= countAt;
	}

	/** Counts what is lost or back. */
	void settle(boolean stands, Map<Integer, Integer> held)
	{
		countAt = -1;
		if (stands && before != null)
		{
			// A second death adds to the grave that already stands.
			less(before, held).forEach((id, n) -> items.merge(id, n, ItemCounts::add));
			since = diedAt;
			after = held;
			before = null;
		}
		else if (!stands)
		{
			// The grave was emptied, or its time ran out and Death holds the things. Food dropped at the death never comes back.
			Map<Integer, Integer> back = less(held, after);
			if (items.keySet().stream().filter(back::containsKey).count() * 2 >= items.size())
			{
				items.clear();
			}
		}
	}

	/** The open grave, or Death's own list, shows what is really there. */
	void opened(Map<Integer, Integer> contents)
	{
		if (!items.isEmpty())
		{
			items = new LinkedHashMap<>(contents);
		}
	}

	/** From the last session, or empty for another character. */
	void load(Map<Integer, Integer> saved, long at)
	{
		before = null;
		after = Map.of();
		items = new LinkedHashMap<>(saved);
		since = at;
		countAt = -1;
	}

	Map<Integer, Integer> items()
	{
		return items;
	}

	long since()
	{
		return since;
	}

	private static Map<Integer, Integer> less(Map<Integer, Integer> from, Map<Integer, Integer> what)
	{
		Map<Integer, Integer> out = new LinkedHashMap<>();
		from.forEach((id, n) ->
		{
			int left = n - what.getOrDefault(id, 0);
			if (left > 0)
			{
				out.put(id, left);
			}
		});
		return out;
	}
}
