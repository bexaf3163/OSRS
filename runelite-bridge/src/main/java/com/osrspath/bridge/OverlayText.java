package com.osrspath.bridge;

import java.awt.Font;
import java.awt.FontMetrics;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Plugin plate text: one font for the whole line and wrapping to the panel width.
 *
 * The RuneScape fonts lack some symbols the plugin uses (✓ ✗ ⚠ ▶ ◀ ●), and RuneLite substitutes them from a system font. In one
 * line the letters and digits came out small and the symbols large ("from Lumbridge", "~62 tiles"). So,
 * if the font chosen in RuneLite cannot display these symbols itself, the whole plugin text is drawn in the Dialog font of the same
 * size and style, which is where RuneLite took those symbols from anyway.
 *
 * Lines are cut in advance so that each fits completely.
 */
final class OverlayText
{
	/** Symbols that the RuneScape fonts lack. */
	private static final String PROBE = "✓✗⚠▶◀●";

	/** Fonts by (RuneLite font, scale): the plates and the ground labels take different ones, the same frame after frame. */
	// Concurrent, not synchronized: the layout tests lay out cards on every core and the lock serialised them.
	private static final Map<List<Object>, Font> FONTS = new java.util.concurrent.ConcurrentHashMap<>();

	private OverlayText()
	{
	}

	/** The plugin plate font from the font chosen in RuneLite; scale is the large HUD (1.25). */
	static Font font(Font base, float scale)
	{
		List<Object> key = Arrays.asList(base, scale);
		Font hit = FONTS.get(key);
		if (hit != null)
		{
			return hit;
		}
		Font own = new Font(base.getFamily(), base.getStyle(), base.getSize());
		Font f;
		if (own.canDisplayUpTo(PROBE) == -1)
		{
			f = base;
		}
		else
		{
			// The "small" RuneScape font is smaller in the replacement too, so the player's choice is not lost.
			float size = base.getFamily().toLowerCase().contains("small") ? base.getSize2D() * 0.85f : base.getSize2D();
			f = new Font(Font.DIALOG, base.getStyle(), Math.round(size));
		}
		if (scale != 1f)
		{
			// A whole size: with a fractional one (17.5 pt) the rounding of line heights and letter descenders differed by a pixel.
			f = f.deriveFont((float) Math.round(f.getSize2D() * scale));
		}
		if (FONTS.size() > 16)
		{
			// The player cycles through fonts in the RuneLite settings, so the old ones are not needed.
			FONTS.clear();
		}
		FONTS.put(key, f);
		return f;
	}

	/**
	 * Lines no wider than width. Wrapping follows word groups ({@link #groups}): a group wider than the line is wrapped by words,
	 * a word wider than the line by letters. So nothing sticks out, and "14" is not left alone on a line. Groups do not
	 * cost an extra line: if there are more lines with them than with wrapping by words, wrapping by words is taken.
	 */
	static List<String> wrap(String text, FontMetrics fm, int width)
	{
		if (text == null || text.trim().isEmpty())
		{
			return new ArrayList<>();
		}
		String[] words = text.trim().split(" +");
		List<String> glued = layout(groups(words), fm, width);
		List<String> plain = layout(Arrays.asList(words), fm, width);
		return glued.size() <= plain.size() ? glued : plain;
	}

	/** Greedy layout by units (groups or words). */
	static List<String> layout(List<String> units, FontMetrics fm, int width)
	{
		List<String> lines = new ArrayList<>();
		StringBuilder line = new StringBuilder();
		for (String group : units)
		{
			if (fits(line, group, fm, width))
			{
				append(line, group);
				continue;
			}
			flush(line, lines);
			if (fm.stringWidth(group) <= width)
			{
				line.append(group);
				continue;
			}
			// A group does not fit even a whole line: by words, and a word longer than the line by letters.
			for (String word : group.split(" "))
			{
				if (fits(line, word, fm, width))
				{
					append(line, word);
					continue;
				}
				flush(line, lines);
				while (fm.stringWidth(word) > width)
				{
					int n = fitting(word, fm, width);
					lines.add(word.substring(0, n));
					word = word.substring(n);
				}
				line.append(word);
			}
		}
		flush(line, lines);
		return lines;
	}

	/**
	 * Words the wrapping does not break, like a non-breaking space in typography: a preposition with the
	 * next word ("of 14", "in zone", "to depart"), a number with a short unit ("+20 HP", "10 000"),
	 * a dash and "·" do not start a line, a short tail of text is not left alone ("14", "Path", "↓").
	 */
	static List<String> groups(String[] words)
	{
		List<String> out = new ArrayList<>();
		String prev = null;
		for (int i = 0; i < words.length; i++)
		{
			String w = words[i];
			if (w.isEmpty())
			{
				continue;
			}
			boolean last = i == words.length - 1;
			boolean glue = prev != null && (shortWord(prev) || separator(w)
				|| (hasDigit(prev) && w.length() <= 3) || (last && w.length() <= 4));
			if (glue)
			{
				out.set(out.size() - 1, out.get(out.size() - 1) + " " + w);
			}
			else
			{
				out.add(w);
			}
			prev = w;
		}
		return out;
	}

	private static boolean shortWord(String w)
	{
		return w.length() <= 2 && w.chars().allMatch(Character::isLetter);
	}

	private static boolean separator(String w)
	{
		return "—".equals(w) || "–".equals(w) || "·".equals(w);
	}

	private static boolean hasDigit(String w)
	{
		return w.chars().anyMatch(Character::isDigit);
	}

	private static boolean fits(StringBuilder line, String next, FontMetrics fm, int width)
	{
		return fm.stringWidth(line.length() == 0 ? next : line + " " + next) <= width;
	}

	private static void append(StringBuilder line, String next)
	{
		if (line.length() > 0)
		{
			line.append(' ');
		}
		line.append(next);
	}

	private static void flush(StringBuilder line, List<String> lines)
	{
		if (line.length() > 0)
		{
			lines.add(line.toString());
			line.setLength(0);
		}
	}

	/** How many leading characters of a word fit (at least one; a surrogate pair is not split). */
	private static int fitting(String word, FontMetrics fm, int width)
	{
		int n = 1;
		while (n < word.length() && fm.stringWidth(word.substring(0, n + 1)) <= width)
		{
			n++;
		}
		if (n < word.length() && Character.isHighSurrogate(word.charAt(n - 1)))
		{
			n = n > 1 ? n - 1 : n + 1;
		}
		return n;
	}

}
