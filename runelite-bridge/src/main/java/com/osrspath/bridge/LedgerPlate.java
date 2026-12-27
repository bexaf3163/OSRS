package com.osrspath.bridge;

import com.osrspath.bridge.OsrsPathGuideOverlay.Part;
import com.osrspath.bridge.OsrsPathGuideOverlay.Row;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.Font;
import java.awt.FontMetrics;
import java.awt.Graphics2D;
import java.awt.Rectangle;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Objects;
import lombok.Value;

/** A small card in the guide's look: a leather title over a parchment page of lines. The bank, exchange and shop cards are drawn by it. */
final class LedgerPlate
{
	/** The bar under the title. */
	private static final int BAR = 4;

	/** What the card shows. progress is 0 to 1 for the bar under the title; null for none. */
	@Value
	static class Plate
	{
		String title;
		Double progress;
		List<HudModel.Line> lines;
		boolean folded;
		int width;
		float scale;
	}

	private final LedgerImage image = new LedgerImage();
	private Plate laidOut;
	private List<Row> rows = Collections.emptyList();
	private Dimension size = new Dimension();
	/** The height of the title, where a click folds the card. */
	private int head;

	int head()
	{
		return head;
	}

	Dimension paint(Graphics2D g, Plate p, int opacity)
	{
		lay(g, p);
		image.paint(g, size, rows, null, opacity, c -> draw(c, opacity));
		return new Dimension(size);
	}

	/** Equal contents are laid out once. */
	Dimension lay(Graphics2D g, Plate p)
	{
		if (!Objects.equals(p, laidOut))
		{
			layout(g, p);
			laidOut = p;
		}
		return size;
	}

	private void layout(Graphics2D g, Plate p)
	{
		Font title = LedgerFont.display(14f * p.scale), body = LedgerFont.text(15.5f * p.scale), small = LedgerFont.text(LedgerGuide.SMALL * p.scale);
		FontMetrics tm = GuideFont.metrics(g, title), fm = GuideFont.metrics(g, body), sm = GuideFont.metrics(g, small);
		int pad = LedgerGuide.PAD, w = p.width - 2 * pad - 20;
		List<String> name = OverlayText.wrap(p.title, tm, w);
		List<Row> out = new ArrayList<>();
		out.add(new Row(Part.TITLE, new Rectangle(pad, 8, w, name.size() * tm.getHeight()), pad, name, null, title, LedgerGuide.GOLD_LIGHT, HudModel.Icon.NONE, null,
			GuideList.Action.NONE, null));
		head = 8 + name.size() * tm.getHeight() + 6;
		int y = head;
		if (!p.folded)
		{
			y += BAR + 6;
			for (HudModel.Line l : p.lines)
			{
				Row r = OsrsPathGuideOverlay.lineRow(Part.LINE, l, fm, sm, body, small, p.width, y, pad, LedgerGuide::ink);
				out.add(r);
				y += r.getBox().height;
			}
			y += 8;
		}
		rows = out;
		size = new Dimension(p.width, y);
	}

	void draw(Graphics2D g, int opacity)
	{
		int page = laidOut.folded ? -1 : head;
		LedgerGuide.background(g, size.width, size.height, page, opacity);
		for (Row r : rows)
		{
			LedgerGuide.paintRow(g, r, false, null, laidOut.scale);
		}
		int chevron = Math.round(10 * laidOut.scale);
		OsrsPathGuideOverlay.paintChevron(g, size.width - LedgerGuide.PAD - chevron, 14, chevron, !laidOut.folded, LedgerGuide.GOLD);
		if (laidOut.progress != null && page >= 0)
		{
			g.setColor(new Color(43, 30, 20));
			g.fillRect(4, page, size.width - 8, BAR);
			g.setColor(laidOut.progress >= 1 ? LedgerGuide.ink(HudModel.Tone.GOOD) : LedgerGuide.GOLD);
			g.fillRect(4, page, (int) Math.round((size.width - 8) * Math.max(0, Math.min(1, laidOut.progress))), BAR);
		}
		LedgerGuide.border(g, size.width, size.height);
	}
}
