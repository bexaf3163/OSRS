package com.osrspath.bridge;

import lombok.Data;

/**
 * The real walk to the arrow's place (POST /walk, since 2.337.0): the app knows rivers, walls and bridges of the surface, so it answers the
 * plugin's WALK event with the bends of the walk. {@link QuestWay} leads the arrow along them and draws the line on the ground.
 */
@Data
class WalkLine
{
	/** Closer than this the arrow points at the place itself. */
	static final int NEAR = 12;
	/** The app is asked again for the same place once the player is this far from where it was asked last. */
	static final int ASK_AGAIN = 10;
	/** Caves and separate areas lie further north; the app's map ends there. */
	private static final int SURFACE_END = 4200;

	private ActiveTarget.WorldPointDto to;
	/** "3222,3218,0 3230,3225,0"; empty when the app knows no walk. */
	private String way;
	private transient int[][] bends;

	String problem()
	{
		if (to == null || way == null)
		{
			return "invalid walk";
		}
		bends = way.isEmpty() ? null : QuestWay.parse(way);
		return bends == null && !way.isEmpty() ? "invalid walk" : null;
	}

	boolean leadsTo(int x, int y)
	{
		return to.getX() == x && to.getY() == y;
	}

	/** Whether the app's map can answer: both ends outdoors on the ground floor, and not side by side. */
	static boolean fits(int x, int y, int plane, int toX, int toY, int toPlane)
	{
		return plane == 0 && toPlane == 0 && y < SURFACE_END && toY < SURFACE_END && Math.max(Math.abs(x - toX), Math.abs(y - toY)) >= NEAR;
	}
}
