package com.osrspath.bridge;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.lang.reflect.Proxy;
import java.util.List;
import net.runelite.api.TileObject;
import net.runelite.api.coords.WorldPoint;
import org.junit.Test;

/**
 * Of several tracked objects with one ID, only the nearest to the reference tile is outlined: the line's tile (Melzar's red doors), or, for a
 * line that spans several places and has no tile, the player (the common ladder 16683 in The Grand Tree's "climb to Glough's house").
 */
public class ObjectShownTest
{
	private static final int LADDER = 16683;

	private static TileObject object(int id, int x, int y, int plane)
	{
		WorldPoint w = new WorldPoint(x, y, plane);
		return (TileObject) Proxy.newProxyInstance(TileObject.class.getClassLoader(), new Class<?>[]{TileObject.class}, (p, m, a) ->
		{
			switch (m.getName())
			{
				case "getId":
					return id;
				case "getWorldLocation":
					return w;
				case "getPlane":
					return plane;
				case "equals":
					return p == a[0];
				case "hashCode":
					return System.identityHashCode(p);
				default:
					return null;
			}
		});
	}

	@Test
	public void ofDozensOfOreVeinsOnlyThoseAtHandAreOutlined()
	{
		int[] at = {3750, 5660, 0};
		TileObject near = object(1, 3755, 5662, 0), far = object(1, 3770, 5660, 0);
		assertFalse(PluginHighlights.tooFar(near, 60, at));
		assertTrue(PluginHighlights.tooFar(far, 60, at));
		assertFalse("a few objects stay marked at any distance", PluginHighlights.tooFar(far, 8, at));
	}

	@Test
	public void onlyTheNearestOfOneIdIsOutlined()
	{
		TileObject glough = object(LADDER, 2476, 3463, 0);
		TileObject far = object(LADDER, 2466, 3495, 0);
		List<TileObject> tracked = List.of(glough, far);
		int[] player = {2478, 3460, 0};
		assertTrue(PluginHighlights.nearestOfItsId(glough, tracked, player));
		assertFalse("another ladder across the stronghold is not the line's", PluginHighlights.nearestOfItsId(far, tracked, player));
	}

	@Test
	public void anotherFloorIsFar()
	{
		TileObject below = object(LADDER, 2476, 3463, 0);
		TileObject here = object(LADDER, 2470, 3470, 1);
		List<TileObject> tracked = List.of(below, here);
		int[] upstairs = {2476, 3463, 1};
		assertTrue(PluginHighlights.nearestOfItsId(here, tracked, upstairs));
		assertFalse(PluginHighlights.nearestOfItsId(below, tracked, upstairs));
	}

	@Test
	public void otherIdsDoNotCompete()
	{
		TileObject ladder = object(LADDER, 2490, 3490, 0);
		TileObject cupboard = object(2434, 2477, 3462, 0);
		assertTrue(PluginHighlights.nearestOfItsId(ladder, List.of(ladder, cupboard), new int[] {2476, 3463, 0}));
	}
}
