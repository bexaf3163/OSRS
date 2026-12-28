package com.osrspath.bridge;

import lombok.Data;
import net.runelite.api.coords.WorldPoint;

/**
 * The real walk to the arrow's place (POST /walk, since 2.337.0): the app knows rivers, walls and bridges, so it answers the
 * plugin's WALK event with the bends of the walk. {@link QuestWay} leads the arrow along them and draws the line on the ground.
 */
@Data
class WalkLine
{
	/** Closer than this the arrow points at the place itself. */
	static final int NEAR = 12;
	/** The app is asked again for the same place once the player is this far from where it was asked last. */
	static final int ASK_AGAIN = 10;
	private ActiveTarget.WorldPointDto to;
	/** "3222,3218,0 3230,3225,0"; empty when the app knows no walk. */
	private String way;
	/** No passage joins the player's cave and the place's (since 2.339.0). */
	private boolean apart;
	/** "White wolf (level 25)": monsters that attack this player and that no way around avoids (since 2.341.0); null for none. */
	private String foes;
	/** The steps left when the last of them is behind. */
	private int foesLeft;
	private transient int[][] bends;

	String problem()
	{
		if (to == null || way == null || ActiveTarget.tooLong(foes))
		{
			return "invalid walk";
		}
		bends = way.isEmpty() ? null : QuestWay.parse(way);
		return bends == null && !way.isEmpty() ? "invalid walk" : null;
	}

	/** "On the way: White wolf (level 25)" on the walk to this target, until they are behind; else null. */
	String warning(WorldPoint at, WorldPoint target)
	{
		return foes == null || bends == null || at == null || target == null || !leadsTo(target.getX(), target.getY())
			|| QuestWay.left(bends, at.getX(), at.getY(), at.getPlane()) <= foesLeft ? null : "On the way: " + foes;
	}

	boolean leadsTo(int x, int y)
	{
		return to.getX() == x && to.getY() == y;
	}

	/** At a ladder or tunnel on the way, whose other end is far from the place itself: the arrow stays there. */
	int[] end(int x, int y)
	{
		int[] last = bends[bends.length - 1];
		return leadsTo(last[0], last[1]) || Math.max(Math.abs(last[0] - x), Math.abs(last[1] - y)) > 2 ? null : last;
	}

	/** Whether the app's map can answer: both ends on the ground floor of the surface or of the caves, and not side by side. */
	static boolean fits(int x, int y, int plane, int toX, int toY, int toPlane)
	{
		return plane == 0 && toPlane == 0 && Navigation.layer(y) == Navigation.layer(toY) && Math.max(Math.abs(x - toX), Math.abs(y - toY)) >= NEAR;
	}
}
