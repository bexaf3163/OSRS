package com.osrspath.bridge;

import lombok.Data;
import net.runelite.api.Client;
import net.runelite.api.Skill;
import net.runelite.api.WorldType;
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
	/** The bends end at a hole: the way goes on through its cave, such as Paterdomus on the way to Canifis (since 2.342.0). */
	private boolean cave;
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

	/** "White wolf (level 25) on the way" on the walk to this target, until they are behind; else null. */
	String warning(WorldPoint at, WorldPoint target)
	{
		return foes == null || bends == null || at == null || target == null || !leadsTo(target.getX(), target.getY())
			|| QuestWay.left(bends, at.getX(), at.getY(), at.getPlane()) <= foesLeft ? null : foes + " on the way";
	}

	boolean leadsTo(int x, int y)
	{
		return to.getX() == x && to.getY() == y;
	}

	/** Whether a way in or out comes before the place itself: its cave is another one, or a cave lies between. */
	boolean crosses()
	{
		return cave && bends != null || apart && Navigation.layer(to.getY()) != 0;
	}

	/** That way in or out for the player's tile; null for none. */
	Portals.Portal portal(int x, int y)
	{
		int[] last = cave ? bends[bends.length - 1] : null;
		return last == null ? Portals.wayOut(x, y, to.getX(), to.getY()) : Portals.mouth(last[0], last[1]);
	}

	/** At a ladder or tunnel on the way, whose other end is far from the place itself: the arrow stays there. */
	int[] end(int x, int y, int plane)
	{
		int[] last = bends[bends.length - 1];
		return leadsTo(last[0], last[1]) || last[2] != plane || Math.max(Math.abs(last[0] - x), Math.abs(last[1] - y)) > 2 ? null : last;
	}

	/** The level for the shortcuts, with a boost; none on a free world. */
	static int agility(Client client)
	{
		return client.getWorldType().contains(WorldType.MEMBERS) ? client.getBoostedSkillLevel(Skill.AGILITY) : 0;
	}

	/** Whether the app's map can answer: both ends on the ground floor of the surface or on any floor of the caves, and not side by side. */
	static boolean fits(int x, int y, int plane, int toX, int toY, int toPlane)
	{
		return Navigation.layer(y) == Navigation.layer(toY) && (Navigation.layer(y) != 0 || plane == 0 && toPlane == 0) && Math.max(Math.abs(x - toX), Math.abs(y - toY)) >= NEAR;
	}
}
