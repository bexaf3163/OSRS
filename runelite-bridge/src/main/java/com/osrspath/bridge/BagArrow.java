package com.osrspath.bridge;

import java.util.List;
import lombok.Getter;

/** A gathering step's arrow to the bank while the bag is full: it starts with the last slot and ends with the first free one. */
final class BagArrow
{
	static final int SLOTS = 28;

	/** What the step does with the full bag; null while a slot is free or the step gathers nothing. */
	@Getter
	private TargetNeeds.BagFull full;
	private NavTarget mine;
	/** The stop the arrow leads to: a dock first, then the bank. */
	private int stop;

	/** The arrow to show now: a new one to the next stop, null where the one it started ends, else the shown one. */
	NavTarget update(TargetNeeds.BagFull step, int used, NavTarget shown)
	{
		full = used < SLOTS ? null : step;
		List<NavTarget> stops = full == null ? List.of() : full.stops();
		if (stops.isEmpty())
		{
			NavTarget next = shown == mine ? null : shown;
			mine = null;
			return next;
		}
		// A place the player chose stays, and after the last stop the arrow does not start again for the same full bag.
		int next = mine == null ? 0 : stop + 1;
		if (shown != null || next >= stops.size() || stops.get(next).prepare() != null)
		{
			return shown;
		}
		stop = next;
		mine = stops.get(next);
		return mine;
	}
}
