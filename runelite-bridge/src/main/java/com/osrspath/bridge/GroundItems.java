package com.osrspath.bridge;

import java.util.HashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import net.runelite.api.Tile;
import net.runelite.api.TileItem;
import net.runelite.api.coords.WorldPoint;

/** Items on the ground that the current quest line, the running work or the arrow is about (since 2.326.0). Client thread. */
@RequiredArgsConstructor
final class GroundItems
{
	private final OsrsPathBridgePlugin plugin;
	/** The name of one such item for each tile that has any. */
	final Map<Tile, String> found = new HashMap<>();

	/** After an item appeared or went; gone is the one that went, which the tile may still list. */
	void look(Tile tile, TileItem gone)
	{
		found.remove(tile);
		for (TileItem item : ActiveTarget.nonNull(tile.getGroundItems()))
		{
			if (item != gone && isWanted(item.getId(), plugin.player.itemName(item.getId())))
			{
				found.put(tile, plugin.itemManager.getItemComposition(item.getId()).getName());
				return;
			}
		}
	}

	private boolean isWanted(int id, String nameKey)
	{
		NavTarget nav = plugin.navTarget;
		ActiveTarget step = plugin.target;
		TargetStages.LineHighlight line = plugin.highlights.lineHl;
		return line.groundIds.contains(id) || line.groundNames.contains(nameKey) || line.itemNames.contains(nameKey)
			|| (step != null && step.getLootNameSet().contains(nameKey)) || plugin.highlights.work.getLootKeys().contains(nameKey)
			|| (nav != null && nav.getItemName() != null && ActiveTarget.nameKey(nav.getItemName()).equals(nameKey));
	}

	/** A field full of loot marks only what lies near, as with objects. */
	boolean isShown(Tile tile)
	{
		int[] at = plugin.highlights.at;
		WorldPoint w = tile.getWorldLocation();
		return at == null || found.size() <= PluginHighlights.CROWD
			|| Math.max(Math.abs(w.getX() - at[0]), Math.abs(w.getY() - at[1])) <= PluginHighlights.CROWD_REACH;
	}
}
