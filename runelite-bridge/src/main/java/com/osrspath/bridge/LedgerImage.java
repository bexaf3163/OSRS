package com.osrspath.bridge;

import java.awt.AlphaComposite;
import java.awt.Dimension;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.util.function.Consumer;

/**
 * A card drawn once into an image that is copied every frame: the leather, the gradients and the spaced labels cost about three times a plain card. It is drawn
 * again when what it shows (compared by identity), the opacity or the screen's scale changes.
 */
final class LedgerImage
{
	private BufferedImage image;
	private Object of;
	private Object hover;
	private int opacity;
	private double scaleX = 1, scaleY = 1;

	void paint(Graphics2D g, Dimension size, Object what, Object hovered, int opaque, Consumer<Graphics2D> draw)
	{
		// A scaled canvas (Windows display scaling, the client's UI scale) would stretch an image made at the layout's size and blur
		// the text: the image is made at the screen's own pixels and copied without scaling.
		AffineTransform t = g.getTransform();
		double sx = t.getScaleX(), sy = t.getScaleY();
		if (image == null || what != of || hovered != hover || opaque != opacity || sx != scaleX || sy != scaleY)
		{
			int w = (int) Math.ceil(size.width * sx), h = (int) Math.ceil(size.height * sy);
			boolean reuse = image != null && image.getWidth() == w && image.getHeight() == h;
			BufferedImage img = reuse ? image : new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
			Graphics2D c = img.createGraphics();
			try
			{
				if (reuse)
				{
					c.setComposite(AlphaComposite.Clear);
					c.fillRect(0, 0, w, h);
					c.setComposite(AlphaComposite.SrcOver);
				}
				c.scale(sx, sy);
				c.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
				c.setRenderingHint(RenderingHints.KEY_FRACTIONALMETRICS, RenderingHints.VALUE_FRACTIONALMETRICS_OFF);
				draw.accept(c);
			}
			finally
			{
				c.dispose();
			}
			image = img;
			of = what;
			hover = hovered;
			opacity = opaque;
			scaleX = sx;
			scaleY = sy;
		}
		Graphics2D d = (Graphics2D) g.create();
		try
		{
			d.setTransform(AffineTransform.getTranslateInstance(t.getTranslateX(), t.getTranslateY()));
			d.drawImage(image, 0, 0, null);
		}
		finally
		{
			d.dispose();
		}
	}
}
