package com.osrspath.bridge;

import lombok.RequiredArgsConstructor;
import net.runelite.api.Client;
import net.runelite.api.Skill;
import net.runelite.api.widgets.Widget;

/** What a {@link Puzzle} reads of the game. */
@RequiredArgsConstructor
final class PuzzleWindow implements Puzzle.Window
{
	private final Client client;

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
			default:
				String text = w.getText();
				return text != null && text.matches("\\d{1,6}") ? Integer.parseInt(text) : MISSING;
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
