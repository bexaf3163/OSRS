package com.osrspath.bridge;

import java.util.function.IntBinaryOperator;
import lombok.RequiredArgsConstructor;
import net.runelite.api.Client;
import net.runelite.api.Skill;
import net.runelite.api.widgets.Widget;

/** What a {@link Puzzle} reads of the game. */
@RequiredArgsConstructor
final class PuzzleWindow implements Puzzle.Window
{
	private final Client client;
	/** The place of a word the game picked, by the told entry of the stage and which of its words; below 1 when it is not known. */
	private final IntBinaryOperator told;

	/** group.child, and the number in its list. */
	static Widget widget(Client client, int... id)
	{
		Widget w = client.getWidget(id[0], id[1]);
		return w == null || id.length != 3 ? w : w.getChild(id[2]);
	}

	@Override
	public int read(char kind, int... id)
	{
		if (kind == 'c')
		{
			return client.getVarcIntValue(id[0]);
		}
		if (kind == 'l')
		{
			return client.getRealSkillLevel(Skill.values()[id[0]]);
		}
		if (kind == 'k')
		{
			return told.applyAsInt(id[0], id[1]);
		}
		if (kind == 'b' || kind == 'p')
		{
			return kind == 'b' ? client.getVarbitValue(id[0]) : client.getVarpValue(id[0]);
		}
		Widget w = widget(client, id);
		if (kind == 'v')
		{
			return w == null || w.isHidden() ? 0 : 1;
		}
		if (w == null)
		{
			return MISSING;
		}
		switch (kind)
		{
			case 'x':
				return w.getOriginalX();
			case 'y':
				return w.getOriginalY();
			case 'm':
				return w.getModelId();
			case 'a':
				return w.getAnimationId();
			case 'r':
				return w.getRotationY();
			case 'g':
				return w.getSpriteId();
			case 'i':
				return w.getItemId();
			default:
				String text = w.getText();
				return text == null ? MISSING : text.matches("\\d{1,6}") ? Integer.parseInt(text) : text.matches("[A-Z]") ? text.charAt(0) - 'A' + 1 : MISSING;
		}
	}

	@Override
	public int child(char kind, int number, int... id)
	{
		Widget list = widget(client, id);
		Widget[] all = list == null ? null : list.getChildren();
		for (int i = 0; all != null && i < all.length; i++)
		{
			if (all[i] != null && (kind == 's' ? all[i].getSpriteId() : all[i].getModelId()) == number)
			{
				return i;
			}
		}
		return -1;
	}

	@Override
	public int[] find(String words, boolean exact, int group, int child)
	{
		Widget list = client.getWidget(group, child);
		return list == null || list.isHidden() ? null : find(list, ActiveTarget.nameKey(words), exact, 0);
	}

	private int[] find(Widget list, String words, boolean exact, int depth)
	{
		for (Widget[] parts : new Widget[][] {list.getDynamicChildren(), list.getStaticChildren(), list.getNestedChildren()})
		{
			for (Widget w : parts == null ? new Widget[0] : parts)
			{
				if (w == null || w.isHidden())
				{
					continue;
				}
				String name = ActiveTarget.nameKey(w.getName());
				if (exact ? name.equals(words) || w.getItemId() > 0 && ActiveTarget.nameKey(client.getItemDefinition(w.getItemId()).getName()).equals(words)
					: name.contains(words) || ActiveTarget.nameKey(w.getText()).contains(words))
				{
					int group = w.getId() >>> 16, child = w.getId() & 0xFFFF;
					return w.getIndex() < 0 ? new int[] {group, child} : new int[] {group, child, w.getIndex()};
				}
				int[] in = depth < 3 ? find(w, words, exact, depth + 1) : null;
				if (in != null)
				{
					return in;
				}
			}
		}
		return null;
	}
}
