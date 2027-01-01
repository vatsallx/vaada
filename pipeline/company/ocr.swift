// ocr IMAGE... : reads each picture with the Mac's own text recognition; words on one line stay on one line, in columns
import Foundation
import Vision
import AppKit
for path in CommandLine.arguments.dropFirst() {
  guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { print("\u{0C}", terminator: ""); continue }
  let req = VNRecognizeTextRequest(); req.recognitionLevel = .accurate; req.usesLanguageCorrection = false
  try? VNImageRequestHandler(cgImage: cg).perform([req])
  var items = (req.results ?? []).compactMap { o -> (CGRect, String)? in o.topCandidates(1).first.map { (o.boundingBox, $0.string) } }
  items.sort { $0.0.midY > $1.0.midY }
  var rows: [[(CGRect, String)]] = []
  for it in items { if let l = rows.last?.last, abs(l.0.midY - it.0.midY) < min(l.0.height, it.0.height) * 0.6 { rows[rows.count - 1].append(it) } else { rows.append([it]) } }
  for r in rows { print(r.sorted { $0.0.minX < $1.0.minX }.map { $0.1 }.joined(separator: "   ")) }
  print("\u{1D}", terminator: "")
  for i in items { print(String(format: "%.4f %.4f %.4f %.4f ", i.0.minX, 1 - i.0.maxY, i.0.maxX, 1 - i.0.minY) + i.1) } // where each piece sits, from the top left
  print("\u{0C}", terminator: "")
}
