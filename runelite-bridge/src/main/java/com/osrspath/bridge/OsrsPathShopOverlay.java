package com.osrspath.bridge;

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
 * A separate window next to the bank, exchange and merchant windows: what to take, what to buy and where it is sold. The list is built by
 * {@link ShopWindow}; here: which game window is open, where to put the card (beside the game window, not over it) and
 * the drawing.
 */
class OsrsPathShopOverlay extends Overlay
{
	static final int WIDTH = 300;
	private static final int GAP = 8;
	private final LedgerPlate card = new LedgerPlate();

	private final Client client;
	private final OsrsPathBridgePlugin plugin;
	private final OsrsPathBridgeConfig config;
	private java.awt.Point offset;
	private Rectangle drawn;
	private Rectangle header;

	@Inject
	OsrsPathShopOverlay(Client client, OsrsPathBridgePlugin plugin, OsrsPathBridgeConfig config)
	{
		this.client = client;
		this.plugin = plugin;
		this.config = config;
		offset = CardFold.offset(config.shopCardOffset());
		// We compute the position ourselves from the game window: it differs for the bank and the merchant.
		setPosition(OverlayPosition.DYNAMIC);
		setLayer(OverlayLayer.ABOVE_WIDGETS);
		setPriority(PRIORITY_HIGH);
	}

	/** Which game window is open and its frame; null means no bank, exchange or merchant. */
	private Open open()
	{
		Widget bank = client.getWidget(InterfaceID.Bankmain.ITEMS_CONTAINER);
		if (InventoryCheckOverlay.visible(bank))
		{
			return new Open(ShopWindow.Place.BANK, client.getWidget(InterfaceID.Bankmain.UNIVERSE));
		}
		Widget ge = client.getWidget(InterfaceID.GeOffers.UNIVERSE);
		if (InventoryCheckOverlay.visible(ge))
		{
			return new Open(ShopWindow.Place.EXCHANGE, ge);
		}
		Widget shop = client.getWidget(InterfaceID.Shopmain.UNIVERSE);
		if (InventoryCheckOverlay.visible(shop))
		{
			return new Open(ShopWindow.Place.SHOP, shop);
		}
		return null;
	}

	private static final class Open
	{
		final ShopWindow.Place place;
		final Widget frame;

		Open(ShopWindow.Place place, Widget frame)
		{
			this.place = place;
			this.frame = frame;
		}
	}

	/** The window lines the player sees now; null means the window is not shown. The plugin needs it too: we hide the old departure check then. */
	ShopWindow.Result current()
	{
		if (!config.showShopWindow())
		{
			return null;
		}
		Open o = open();
		return o == null ? null : result(o);
	}

	/** The step's card for this game window with the inventory cleanup under it (or the cleanup alone); null means nothing to show. */
	private ShopWindow.Result result(Open o)
	{
		return ShopWindow.withCleanup(ShopWindow.build(o.place, plugin.getGuideView(), atTransportStop()), o.place, plugin.snapshot.cleanupLines());
	}

	/** The player stands by the stop the transport's preparation leads to (the shop that sells its supplies). */
	private boolean atTransportStop()
	{
		StepGuide.View v = plugin.getGuideView();
		PrepPlan p = v == null ? null : v.getPrep();
		PrepPlan.Tile t = p != null && p.hasTransport() ? p.getRecommendedTransport().getTile() : null;
		net.runelite.api.Player me = client.getLocalPlayer();
		if (t == null || me == null)
		{
			return false;
		}
		net.runelite.api.coords.WorldPoint at = me.getWorldLocation();
		return at.getPlane() == t.getPlane() && Math.max(Math.abs(at.getX() - t.getX()), Math.abs(at.getY() - t.getY())) <= STOP_TILES;
	}

	/** How close to the stop's tile a shop window counts as that stop's shop. */
	static final int STOP_TILES = 15;

	@Override
	public Dimension render(Graphics2D g)
	{
		Open o = config.showShopWindow() ? open() : null;
		ShopWindow.Result r = o == null ? null : result(o);
		// One card at the exchange: when the bulk list draws, this one stays out (ExchangeView).
		if (r != null && o.place == ShopWindow.Place.EXCHANGE && ExchangeView.choose(plugin.exchangeBulk(), r) != ExchangeView.Card.STEP)
		{
			r = null;
		}
		if (r == null)
		{
			plugin.debug.shopWindowShown(false);
			drawn = null;
			header = null;
			return null;
		}
		plugin.debug.shopWindowShown(true);
		plugin.debug.uiShown("shop", ShopWindow.plain(r));
		Rectangle frame = o.frame != null && !o.frame.isHidden() ? o.frame.getBounds() : null;
		boolean folded = CardFold.folded(config.foldedCards(), CardFold.SHOP);
		float scale = config.hudLarge() ? Hud.LARGE : 1f;
		int width = Math.round(WIDTH * scale);
		java.awt.Point at = place(frame, client.getCanvasWidth(), client.getCanvasHeight(), width);
		// Moved with Alt+drag (CardMouse): the offset from its own place, kept inside the canvas.
		at = new java.awt.Point(Math.max(0, Math.min(client.getCanvasWidth() - width, at.x + offset.x)), Math.max(0, Math.min(client.getCanvasHeight() - 40, at.y + offset.y)));
		g.translate(at.x, at.y);
		Dimension size = card.paint(g, plate(r, folded, width, scale), config.hudOpacity());
		g.translate(-at.x, -at.y);
		drawn = new Rectangle(at.x, at.y, size.width, size.height);
		header = new Rectangle(at.x, at.y, size.width, card.head());
		return size;
	}

	/** The card's top-left corner: to the left of the game window if there is room, otherwise to the right, otherwise in the screen corner. */
	static java.awt.Point place(Rectangle frame, int canvasW, int canvasH, int width)
	{
		if (frame == null)
		{
			return new java.awt.Point(GAP, GAP);
		}
		int y = Math.max(GAP, Math.min(frame.y, canvasH - 120));
		if (frame.x - width - GAP >= 0)
		{
			return new java.awt.Point(frame.x - width - GAP, y);
		}
		if (frame.x + frame.width + GAP + width <= canvasW)
		{
			return new java.awt.Point(frame.x + frame.width + GAP, y);
		}
		return new java.awt.Point(GAP, GAP);
	}

	/** Where the card was drawn and its title, for CardMouse; null when it is not shown. */
	Rectangle drawn()
	{
		return drawn;
	}

	Rectangle header()
	{
		return header;
	}

	java.awt.Point offset()
	{
		return new java.awt.Point(offset);
	}

	void setOffset(java.awt.Point p)
	{
		offset = new java.awt.Point(p);
	}

	/** The card's contents. Static: a test draws it with the real fonts without a client. */
	static LedgerPlate.Plate plate(ShopWindow.Result r, boolean folded, int width, float scale)
	{
		List<HudModel.Line> lines = new ArrayList<>();
		for (ShopWindow.Row row : r.getRows())
		{
			lines.add(HudModel.Line.small(icon(row.getMark()), row.getText(), tone(row.getMark())));
		}
		return new LedgerPlate.Plate(r.getTitle(), null, lines, folded, width, scale);
	}

	private static HudModel.Icon icon(ShopWindow.Mark m)
	{
		switch (m)
		{
			case TODO:
				return HudModel.Icon.NEXT;
			case BAD:
			case DROP:
				return HudModel.Icon.MISSING;
			case GOOD:
				return HudModel.Icon.CHECK;
			case SELL:
				return HudModel.Icon.GO;
			case REVIEW:
				return HudModel.Icon.UNKNOWN;
			case WARN:
				return HudModel.Icon.WARN;
			default:
				return HudModel.Icon.DOT;
		}
	}

	private static HudModel.Tone tone(ShopWindow.Mark m)
	{
		switch (m)
		{
			case TODO:
				return HudModel.Tone.TEXT;
			case BAD:
			case DROP:
				return HudModel.Tone.DANGER;
			case GOOD:
				return HudModel.Tone.GOOD;
			case SELL:
				return HudModel.Tone.LINK;
			case REVIEW:
			case WARN:
				return HudModel.Tone.CAUTION;
			default:
				return HudModel.Tone.MUTED;
		}
	}
}
