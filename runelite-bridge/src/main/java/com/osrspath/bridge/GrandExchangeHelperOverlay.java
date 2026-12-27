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
import net.runelite.client.ui.overlay.Overlay;
import net.runelite.client.ui.overlay.OverlayLayer;
import net.runelite.client.ui.overlay.OverlayPosition;

/**
 * The Grand Exchange hint: the bulk list from the app, what you already have, what is in an order and what to
 * search for next.
 *
 * The text is not put into the exchange search: RuneLite has no public API for that, and writing into the chat
 * input field is already input automation. The name is copied with the "Copy name" button in the app.
 * Orders are not placed or confirmed, only by the player.
 */
class GrandExchangeHelperOverlay extends Overlay
{
	static final int WIDTH = 280;
	private static final int MAX_ROWS = 12;

	private final Client client;
	private final OsrsPathBridgePlugin plugin;
	private final OsrsPathBridgeConfig config;
	private final LedgerPlate card = new LedgerPlate();

	@Inject
	GrandExchangeHelperOverlay(Client client, OsrsPathBridgePlugin plugin, OsrsPathBridgeConfig config)
	{
		super(plugin);
		this.client = client;
		this.plugin = plugin;
		this.config = config;
		setPosition(OverlayPosition.BOTTOM_RIGHT);
		setLayer(OverlayLayer.ABOVE_WIDGETS);
		setPriority(PRIORITY_HIGH);
		setMovable(true);
		setResizable(true);
	}

	@Override
	public Dimension render(Graphics2D g)
	{
		List<ShoppingPlan.Row> rows = plugin.exchangeBulk();
		if (rows.isEmpty() || !InventoryCheckOverlay.visible(client.getWidget(InterfaceID.GeOffers.UNIVERSE)))
		{
			return null;
		}
		// One card at the exchange: the bulk list or the step's "what to buy", never both (ExchangeView).
		ShopWindow.Result step = config.showShopWindow() ? ShopWindow.build(ShopWindow.Place.EXCHANGE, plugin.getGuideView()) : null;
		if (ExchangeView.choose(rows, step) != ExchangeView.Card.BULK)
		{
			return null;
		}
		float scale = config.hudLarge() ? Hud.LARGE : 1f;
		return card.paint(g, plate(rows, ExchangeView.extras(rows, step), CardFold.folded(config.foldedCards(), CardFold.BULK),
			Hud.panelWidth(this, Math.round(WIDTH * scale)), scale), config.hudOpacity());
	}

	/** Where a click folds or opens the card; null before it is drawn. */
	Rectangle header()
	{
		Rectangle b = getBounds();
		return b == null || b.isEmpty() ? null : new Rectangle(b.x, b.y, b.width, card.head());
	}

	/** The card's contents: what is left to buy first, then the step's purchases the list does not hold ({@link ExchangeView#extras}). Static for the tests. */
	static LedgerPlate.Plate plate(List<ShoppingPlan.Row> rows, List<String> extras, boolean folded, int width, float scale)
	{
		long have = rows.stream().filter(r -> r.getState() == ShoppingPlan.RowState.HAVE).count();
		List<ShoppingPlan.Row> ordered = new ArrayList<>(rows);
		ordered.sort((a, b) -> Boolean.compare(a.getState() == ShoppingPlan.RowState.HAVE, b.getState() == ShoppingPlan.RowState.HAVE));
		List<Line> lines = new ArrayList<>();
		for (ShoppingPlan.Row r : ordered.subList(0, Math.min(MAX_ROWS, rows.size())))
		{
			lines.add(line(r));
		}
		if (rows.size() > MAX_ROWS)
		{
			lines.add(Line.small(Icon.NONE, "... " + (rows.size() - MAX_ROWS) + " more", Tone.MUTED));
		}
		if (!extras.isEmpty())
		{
			lines.add(Line.of(Icon.NONE, "Also for the step", Tone.TEXT));
			extras.forEach(x -> lines.add(Line.small(Icon.DOT, x, Tone.TEXT)));
		}
		lines.add(Line.small(Icon.NONE, "Name: use the 'Copy' button in OSRS Path", Tone.MUTED));
		String title = have == rows.size() ? "Bulk list: have everything" : "Bulk list · buy " + (rows.size() - have);
		return new LedgerPlate.Plate(title, rows.isEmpty() ? null : (double) have / rows.size(), lines, folded, width, scale);
	}

	private static Line line(ShoppingPlan.Row r)
	{
		String amount = r.getNeed() > 0 ? r.getHave() + "/" + r.getNeed() + (r.isDoses() ? " doses" : "") : r.getHave() > 0 ? "have " + r.getHave() : "as needed";
		switch (r.getState())
		{
			case HAVE:
				return Line.small(Icon.CHECK, r.getName(), Tone.GOOD).withRight(amount);
			case BOUGHT:
				return Line.small(Icon.GO, r.getName(), Tone.GOOD).withRight(r.getOffer());
			case BUYING:
				return Line.small(Icon.UNKNOWN, r.getName(), Tone.MUTED).withRight(r.getOffer());
			default:
				return Line.small(r.isNext() ? Icon.NEXT : Icon.DOT, r.getName(), r.isNext() ? Tone.LINK : Tone.TEXT).withRight(amount);
		}
	}
}
