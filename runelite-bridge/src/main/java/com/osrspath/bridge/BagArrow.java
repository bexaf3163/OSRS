package com.osrspath.bridge;

import lombok.Getter;

/** A gathering step's arrow to the bank while the bag is full: it starts with the last slot and ends with the first free one. */
final class BagArrow
{
	static final int SLOTS = 28;

	/** What the step does with the full bag; null while a slot is free or the step gathers nothing. */
	@Getter
	private TargetNeeds.BagFull full;
	private NavTarget mine;

	/** The arrow to show now: a new one to the bank, null where the one it started ends, else the shown one. */
	NavTarget update(TargetNeeds.BagFull step, int used, NavTarget shown)
	{
		full = used < SLOTS ? null : step;
		NavTarget bank = full == null ? null : full.navTarget();
		if (bank == null)
		{
			NavTarget next = shown == mine ? null : shown;
			mine = null;
			return next;
		}
		// A place the player chose stays, and an arrow that reached the bank does not start again for the same full bag.
		if (mine != null || shown != null || bank.prepare() != null)
		{
			return shown;
		}
		mine = bank;
		return mine;
	}
}
