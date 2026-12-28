package com.osrspath.bridge;

import java.util.HashMap;
import java.util.Map;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import net.runelite.api.EquipmentInventorySlot;
import net.runelite.api.ItemContainer;
import net.runelite.api.Tile;
import net.runelite.api.TileItem;
import net.runelite.api.coords.WorldPoint;
import net.runelite.api.gameval.InventoryID;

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
		return isWanted(id, nameKey, plugin.highlights.lineHl, plugin.target, plugin.highlights.work, plugin.navTarget) || isShot(plugin.target, id);
	}

	/** By the quest line, the training step, the money method and the arrow, in this order. */
	static boolean isWanted(int id, String nameKey, TargetStages.LineHighlight line, ActiveTarget step, Clicks work, NavTarget nav)
	{
		return line.groundIds.contains(id) || line.groundNames.contains(nameKey) || line.itemNames.contains(nameKey)
			|| (step != null && step.getLootNameSet().contains(nameKey)) || work.getLootKeys().contains(nameKey)
			|| (nav != null && nav.getItemName() != null && ActiveTarget.nameKey(nav.getItemName()).equals(nameKey));
	}

	/** The plan counts on 4 of 5 arrows coming back, so what the player shoots is marked while Ranged trains. */
	private boolean isShot(ActiveTarget step, int id)
	{
		ItemContainer worn = plugin.client.getItemContainer(InventoryID.WORN);
		return worn != null && step != null && step.getPacing() != null && "ranged".equalsIgnoreCase(step.getPacing().getSkill())
			&& Stream.of(EquipmentInventorySlot.AMMO, EquipmentInventorySlot.WEAPON).map(s -> worn.getItem(s.getSlotIdx())).anyMatch(i -> i != null && i.getId() == id);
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
