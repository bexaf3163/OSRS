package com.osrspath.bridge;

import com.osrspath.bridge.HudModel.Icon;
import com.osrspath.bridge.HudModel.Line;
import com.osrspath.bridge.HudModel.Tone;
import java.awt.Dimension;
import java.awt.Graphics2D;
import java.awt.Rectangle;
import java.util.ArrayList;
import java.util.List;
import javax.inject.Inject;
import net.runelite.api.Client;
import net.runelite.api.gameval.InterfaceID;
import net.runelite.api.widgets.Widget;
import net.runelite.client.ui.overlay.Overlay;
import net.runelite.client.ui.overlay.OverlayLayer;
import net.runelite.client.ui.overlay.OverlayPosition;

/**
 * The departure check with the bank open: "Rope 1/1", "Cooked chicken · +3 HP 2/5", "not in bank".
 * The counting is in the plugin, from ItemContainerChanged events; here it is only shown. What is needed is highlighted in the bank by
 * OsrsPathItemOverlay. Items are not moved: the player does that.
 */
class InventoryCheckOverlay extends Overlay
{
	static final int WIDTH = 270;
	private static final int MAX_ROWS = 14;

	private final Client client;
	private final OsrsPathBridgePlugin plugin;
	private final OsrsPathBridgeConfig config;
	private final LedgerPlate card = new LedgerPlate();

	@Inject
	InventoryCheckOverlay(Client client, OsrsPathBridgePlugin plugin, OsrsPathBridgeConfig config)
	{
		super(plugin);
		this.client = client;
		this.plugin = plugin;
		this.config = config;
		// Above the game windows, otherwise the bank window would cover the panel. Bottom right, above the bag: the bank buttons are free.
		setPosition(OverlayPosition.BOTTOM_RIGHT);
		setLayer(OverlayLayer.ABOVE_WIDGETS);
		setPriority(PRIORITY_HIGH);
		setMovable(true);
		setResizable(true);
	}

	static boolean visible(Widget w)
	{
		return w != null && !w.isHidden();
	}

	@Override
	public Dimension render(Graphics2D g)
	{
		Checklist.Result r = plugin.getChecklist();
		if (plugin.isShopShown() || !config.showChecklist() || (plugin.getTarget() == null && plugin.quests.run == null) || r.getRows().isEmpty()
			|| !visible(client.getWidget(InterfaceID.Bankmain.ITEMS_CONTAINER)))
		{
			return null;
		}
		float scale = config.hudLarge() ? Hud.LARGE : 1f;
		return card.paint(g, plate(r, CardFold.folded(config.foldedCards(), CardFold.CHECK), Hud.panelWidth(this, Math.round(WIDTH * scale)), scale), config.hudOpacity());
	}

	/** Where a click folds or opens the card; null before it is drawn. */
	Rectangle header()
	{
		Rectangle b = getBounds();
		return b == null || b.isEmpty() ? null : new Rectangle(b.x, b.y, b.width, card.head());
	}

	/** The card's contents: what is left to take first. Static: a test draws it with the real fonts without a client. */
	static LedgerPlate.Plate plate(Checklist.Result r, boolean folded, int width, float scale)
	{
		List<Line> lines = new ArrayList<>();
		List<Checklist.Row> rows = new ArrayList<>(r.getRows());
		rows.sort((a, b) -> Boolean.compare(a.getState() == Checklist.State.IN_BAG_READY, b.getState() == Checklist.State.IN_BAG_READY));
		for (Checklist.Row row : rows.subList(0, Math.min(MAX_ROWS, rows.size())))
		{
			lines.add(line(row));
		}
		if (rows.size() > MAX_ROWS)
		{
			lines.add(Line.small(Icon.NONE, "... " + (rows.size() - MAX_ROWS) + " more", Tone.MUTED));
		}
		boolean missing = rows.stream().anyMatch(x -> x.getState() == Checklist.State.NOT_FOUND_IN_BANK);
		boolean onlyWear = rows.stream().allMatch(x -> x.getState() == Checklist.State.IN_BAG_READY || x.getState() == Checklist.State.NOT_EQUIPPED);
		lines.add(r.isReady() ? Line.of(Icon.CHECK, "Ready to depart", Tone.GOOD)
			: Line.of(Icon.NEXT, missing ? "Missing in the bank too - see 'where to get it' in the app" : onlyWear ? "Wear the highlighted items from your bag"
				: "Take the highlighted items from the bank", Tone.CAUTION));
		long ready = rows.stream().filter(x -> x.getState() == Checklist.State.IN_BAG_READY).count();
		return new LedgerPlate.Plate("Departure check", rows.isEmpty() ? null : (double) ready / rows.size(), lines, folded, width, scale);
	}

	private static Line line(Checklist.Row row)
	{
		String name = row.getName() + (row.getHeals() != null ? " · +" + row.getHeals() + " HP" : "");
		String inBank = row.getInBank() > 0 ? " · in bank " + row.getInBank() : "";
		switch (row.getState())
		{
			case IN_BAG_READY:
				return Line.small(Icon.CHECK, name, Tone.GOOD).withRight(row.amount());
			case NOT_FOUND_IN_BANK:
				return Line.small(Icon.MISSING, name, Tone.CAUTION).withRight(row.amount() + (inBank.isEmpty() ? " · not in bank" : inBank));
			case NOT_EQUIPPED:
				return Line.small(Icon.UNKNOWN, name, Tone.CAUTION).withRight(row.amount() + " worn");
			default:
				return Line.small(Icon.BANK, name, Tone.DANGER).withRight(row.amount() + inBank);
		}
	}
}
