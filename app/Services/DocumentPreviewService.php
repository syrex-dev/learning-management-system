<?php

namespace App\Services;

use App\Models\Material;
use App\Models\Submission;
use DOMDocument;
use DOMElement;
use DOMXPath;
use ZipArchive;

class DocumentPreviewService
{
    public function detectExtension(Material $material): string
    {
        foreach ([$material->file_name, $material->external_url] as $candidate) {
            if (! $candidate || preg_match('#^https?://#i', $candidate)) {
                continue;
            }
            $ext = strtolower(pathinfo($candidate, PATHINFO_EXTENSION));
            if ($ext !== '') {
                return $ext;
            }
        }

        return match ($material->type) {
            'pdf' => 'pdf',
            'doc' => 'docx',
            'slide' => 'pptx',
            'video' => 'video',
            'audio' => 'mp3',
            default => 'text',
        };
    }

    /**
     * Extract structured preview payload for documents so DOCX, PPTX, PDF, and legacy Office files
     * can be viewed inline directly in the LMS without third-party cloud viewers.
     *
     * @return array<string, mixed>
     */
    public function inspect(?string $fullPath, string $extension, ?string $fallbackText = null): array
    {
        $ext = strtolower($extension);

        if ($ext === 'pdf') {
            return [
                'format' => 'pdf',
                'supports_iframe' => true,
                'summary' => ['label' => 'Dokumen PDF'],
                'blocks' => [],
                'slides' => [],
            ];
        }

        if (in_array($ext, ['png', 'jpg', 'jpeg', 'webp', 'gif'], true)) {
            return [
                'format' => 'image',
                'supports_iframe' => false,
                'summary' => ['label' => 'Gambar'],
                'blocks' => [],
                'slides' => [],
            ];
        }

        if (in_array($ext, ['mp4', 'webm', 'ogg'], true)) {
            return [
                'format' => 'video',
                'supports_iframe' => false,
                'summary' => ['label' => 'Video'],
                'blocks' => [],
                'slides' => [],
            ];
        }

        if (in_array($ext, ['mp3', 'wav', 'm4a'], true)) {
            return [
                'format' => 'audio',
                'supports_iframe' => false,
                'summary' => ['label' => 'Audio ('.strtoupper($ext).')'],
                'blocks' => [],
                'slides' => [],
            ];
        }

        if ($ext === 'zip' && $fullPath && is_file($fullPath)) {
            $entries = [];
            $zip = new ZipArchive;
            if ($zip->open($fullPath) === true) {
                $limit = min($zip->numFiles, 80);
                for ($i = 0; $i < $limit; $i++) {
                    $stat = $zip->statIndex($i);
                    if ($stat !== false) {
                        $entries[] = [
                            'type' => 'list_item',
                            'text' => $stat['name'].' ('.max(1, (int) round(($stat['size'] ?? 0) / 1024)).' KB)',
                        ];
                    }
                }
                $totalFiles = $zip->numFiles;
                $zip->close();

                return [
                    'format' => 'archive',
                    'supports_iframe' => false,
                    'summary' => ['label' => "Arsip ZIP ({$totalFiles} berkas)", 'blocks_count' => count($entries)],
                    'blocks' => $entries,
                    'slides' => [],
                ];
            }
        }

        if ($ext === 'csv' && $fullPath && is_file($fullPath)) {
            $rows = [];
            if (($fh = @fopen($fullPath, 'rb')) !== false) {
                while (count($rows) < 60 && ($row = fgetcsv($fh)) !== false) {
                    $rows[] = array_map(fn ($v) => (string) $v, array_slice($row, 0, 12));
                }
                fclose($fh);
            }
            if ($rows !== []) {
                return [
                    'format' => 'docx',
                    'supports_iframe' => false,
                    'summary' => ['label' => 'Tabel CSV ('.count($rows).' baris)', 'blocks_count' => 1],
                    'blocks' => [['type' => 'table', 'rows' => $rows]],
                    'slides' => [],
                ];
            }
        }

        if ($ext === 'docx' && $fullPath && is_file($fullPath)) {
            $parsed = $this->parseDocx($fullPath);
            if ($parsed !== null) {
                return $parsed;
            }
        }

        if ($ext === 'pptx' && $fullPath && is_file($fullPath)) {
            $parsed = $this->parsePptx($fullPath);
            if ($parsed !== null) {
                return $parsed;
            }
        }

        if (in_array($ext, ['doc', 'ppt'], true) && $fullPath && is_file($fullPath)) {
            return $this->parseLegacyOfficeBinary($fullPath, $ext, $fallbackText);
        }

        $blocks = $this->fallbackParagraphs($fallbackText);

        return [
            'format' => in_array($ext, ['docx', 'pptx', 'doc', 'ppt'], true) ? $ext : 'text',
            'supports_iframe' => false,
            'summary' => [
                'blocks_count' => count($blocks),
                'has_binary' => $fullPath && is_file($fullPath),
            ],
            'blocks' => $blocks,
            'slides' => [],
        ];
    }

    /**
     * Generate a clean, valid single-page PDF 1.4 binary for seeded/metadata-only PDF items
     * so every PDF material in the LMS can be viewed directly inline even without an uploaded binary.
     */
    public function buildSyntheticPdf(Material $material): string
    {
        $courseClass = $material->session?->courseClass;
        $courseName = $courseClass?->course?->name ?? 'Pembelajaran Terpadu';
        $classCode = $courseClass?->code ?? 'PANDU';
        $sessionTitle = $material->session
            ? "Pertemuan {$material->session->session_number}: {$material->session->title}"
            : 'Materi Perkuliahan';

        $bodyText = trim((string) ($material->preview_content ?: $material->description ?: ''));
        if ($bodyText === '') {
            $bodyText = 'Dokumen pembelajaran resmi Politeknik Mardira Indonesia (PANDU LMS).';
        }

        return $this->renderFormattedPdf(
            "POLITEKNIK MARDIRA INDONESIA · {$classCode}",
            $material->title,
            "{$courseName} - {$sessionTitle}",
            $bodyText,
            $material->session?->sub_cpmk ? 'Capaian Pembelajaran Sesi:' : null,
            $material->session?->sub_cpmk ?: null,
            'PANDU LMS Politeknik Mardira Indonesia · Dokumen Akses Aman 5 Menit'
        );
    }

    /**
     * Generate a clean readable PDF for metadata-only seeded assignment submissions without a stored binary.
     */
    public function buildSubmissionPdf(Submission $submission): string
    {
        $studentName = $submission->student?->name ?? 'Mahasiswa';
        $studentIdent = $submission->student?->identifier ?? '-';
        $assignmentTitle = $submission->assignment?->title ?? 'Pengumpulan Tugas';
        $fileName = $submission->file_name ?: 'jawaban-tugas.pdf';
        $bodyText = trim((string) ($submission->text_answer ?: 'Ringkasan jawaban pengumpulan tugas mahasiswa.'));

        return $this->renderFormattedPdf(
            "PENGUMPULAN TUGAS · {$studentIdent}",
            $assignmentTitle,
            "{$studentName} ({$fileName} · {$submission->file_size_kb} KB)",
            $bodyText,
            null,
            null,
            'PANDU LMS Politeknik Mardira Indonesia · Arsip Pengumpulan Mahasiswa'
        );
    }

    private function renderFormattedPdf(
        string $eyebrow,
        string $title,
        string $subtitle,
        string $bodyText,
        ?string $extraHeading,
        ?string $extraBody,
        string $footerText
    ): string {
        $lines = [];
        $lines[] = ['font' => 'F2', 'size' => 9, 'color' => '0.145 0.388 0.922 rg', 'text' => $this->toPdfAscii($eyebrow), 'y' => 764];
        $titleWrapped = explode("\n", wordwrap($this->toPdfAscii($title), 54, "\n", true));
        $y = 744;
        foreach ($titleWrapped as $tLine) {
            $lines[] = ['font' => 'F2', 'size' => 14, 'color' => '0.07 0.09 0.14 rg', 'text' => $tLine, 'y' => $y];
            $y -= 18;
        }
        $lines[] = ['font' => 'F1', 'size' => 10, 'color' => '0.32 0.37 0.45 rg', 'text' => $this->toPdfAscii($subtitle), 'y' => min($y, 706)];
        $y = min($y, 706) - 28;

        foreach (preg_split('/\r\n|\r|\n/', $bodyText) ?: [] as $rawParagraph) {
            $trimmed = trim($rawParagraph);
            if ($trimmed === '') {
                $y -= 10;

                continue;
            }
            $wrapped = wordwrap($this->toPdfAscii($trimmed), 78, "\n", true);
            foreach (explode("\n", $wrapped) as $line) {
                if ($y < 84) {
                    break;
                }
                $lines[] = ['font' => 'F1', 'size' => 11, 'color' => '0.12 0.15 0.20 rg', 'text' => $line, 'y' => $y];
                $y -= 16;
            }
        }

        if ($extraHeading && $extraBody && $y > 110) {
            $y -= 12;
            $lines[] = ['font' => 'F2', 'size' => 10, 'color' => '0.145 0.388 0.922 rg', 'text' => $this->toPdfAscii($extraHeading), 'y' => $y];
            $y -= 16;
            foreach (explode("\n", wordwrap($this->toPdfAscii($extraBody), 78, "\n", true)) as $line) {
                if ($y < 84) {
                    break;
                }
                $lines[] = ['font' => 'F1', 'size' => 10, 'color' => '0.20 0.24 0.30 rg', 'text' => $line, 'y' => $y];
                $y -= 15;
            }
        }

        $stream = "0.145 0.388 0.922 rg\n54 784 487 4 re f\n";
        $stream .= "0.945 0.961 0.988 rg\n54 692 487 92 re f\n";
        $stream .= "0.85 0.88 0.93 RG\n1 w\n54 692 m 541 692 l S\n54 64 m 541 64 l S\n";
        $stream .= "BT\n";
        foreach ($lines as $item) {
            $escaped = str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $item['text']);
            $stream .= "{$item['color']}\n/{$item['font']} {$item['size']} Tf\n1 0 0 1 66 {$item['y']} Tm\n({$escaped}) Tj\n";
        }
        $safeFooter = str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $this->toPdfAscii($footerText));
        $stream .= "0.45 0.48 0.54 rg\n/F1 8 Tf\n1 0 0 1 54 48 Tm\n({$safeFooter}) Tj\n";
        $stream .= "ET\n";

        $objects = [
            1 => '<< /Type /Catalog /Pages 2 0 R >>',
            2 => '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            3 => '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /ProcSet [/PDF /Text] /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
            4 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
            5 => '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
            6 => '<< /Length '.strlen($stream)." >>\nstream\n{$stream}endstream",
        ];

        $pdf = "%PDF-1.4\n";
        $offsets = [0];
        foreach ($objects as $num => $body) {
            $offsets[$num] = strlen($pdf);
            $pdf .= "{$num} 0 obj\n{$body}\nendobj\n";
        }
        $xrefPos = strlen($pdf);
        $pdf .= "xref\n0 ".(count($objects) + 1)."\n";
        $pdf .= "0000000000 65535 f \n";
        foreach ($objects as $num => $_) {
            $pdf .= sprintf("%010d 00000 n \n", $offsets[$num]);
        }
        $pdf .= "trailer\n<< /Size ".(count($objects) + 1)." /Root 1 0 R >>\n";
        $pdf .= "startxref\n{$xrefPos}\n%%EOF";

        return $pdf;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function parseDocx(string $fullPath): ?array
    {
        $zip = new ZipArchive;
        if ($zip->open($fullPath) !== true) {
            return null;
        }

        try {
            $documentXml = $zip->getFromName('word/document.xml');
            if ($documentXml === false) {
                return null;
            }

            $rels = $this->readRelationships($zip, 'word/_rels/document.xml.rels');
            $imagesCache = [];

            $dom = new DOMDocument;
            $prevErrors = libxml_use_internal_errors(true);
            $loaded = $dom->loadXML($documentXml);
            libxml_clear_errors();
            libxml_use_internal_errors($prevErrors);

            if (! $loaded) {
                return null;
            }

            $xpath = new DOMXPath($dom);
            $xpath->registerNamespace('w', 'http://schemas.openxmlformats.org/wordprocessingml/2006/main');
            $xpath->registerNamespace('r', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships');
            $xpath->registerNamespace('a', 'http://schemas.openxmlformats.org/drawingml/2006/main');

            $blocks = [];
            $wordCount = 0;
            $tablesCount = 0;

            $bodyChildren = $xpath->query('/w:document/w:body/*');
            if ($bodyChildren !== false) {
                foreach ($bodyChildren as $node) {
                    if (! $node instanceof DOMElement) {
                        continue;
                    }

                    if ($node->localName === 'p') {
                        $styleNode = $xpath->query('./w:pPr/w:pStyle/@w:val', $node)->item(0);
                        $styleVal = $styleNode ? strtolower($styleNode->nodeValue ?? '') : '';
                        $isList = $xpath->query('./w:pPr/w:numPr', $node)->length > 0;

                        // Extract embedded images inside this paragraph
                        $blips = $xpath->query('.//a:blip/@r:embed', $node);
                        if ($blips !== false) {
                            foreach ($blips as $blipAttr) {
                                $rId = $blipAttr->nodeValue ?? '';
                                $dataUri = $this->resolveZipImageDataUri($zip, 'word/', $rels[$rId] ?? null, $imagesCache);
                                if ($dataUri !== null && count($imagesCache) <= 8) {
                                    $blocks[] = ['type' => 'image', 'data_uri' => $dataUri];
                                }
                            }
                        }

                        $runs = [];
                        $plainParts = [];
                        $runNodes = $xpath->query('.//w:r', $node);
                        if ($runNodes !== false) {
                            foreach ($runNodes as $rNode) {
                                if (! $rNode instanceof DOMElement) {
                                    continue;
                                }
                                $textParts = [];
                                foreach ($rNode->childNodes as $child) {
                                    if (! $child instanceof DOMElement) {
                                        continue;
                                    }
                                    if ($child->localName === 't') {
                                        $textParts[] = $child->textContent;
                                    } elseif ($child->localName === 'tab') {
                                        $textParts[] = '  ';
                                    } elseif ($child->localName === 'br') {
                                        $textParts[] = "\n";
                                    }
                                }
                                $txt = implode('', $textParts);
                                if ($txt === '') {
                                    continue;
                                }
                                $bold = $xpath->query('./w:rPr/w:b[not(@w:val="0") and not(@w:val="false")]', $rNode)->length > 0;
                                $italic = $xpath->query('./w:rPr/w:i[not(@w:val="0") and not(@w:val="false")]', $rNode)->length > 0;
                                $underline = $xpath->query('./w:rPr/w:u[not(@w:val="none")]', $rNode)->length > 0;
                                $runs[] = [
                                    'text' => $txt,
                                    'bold' => $bold,
                                    'italic' => $italic,
                                    'underline' => $underline,
                                ];
                                $plainParts[] = $txt;
                            }
                        }

                        $plainText = trim(implode('', $plainParts));
                        if ($plainText === '') {
                            continue;
                        }

                        $wordCount += str_word_count($plainText);

                        $headingLevel = null;
                        if (str_contains($styleVal, 'title') && ! str_contains($styleVal, 'subtitle')) {
                            $headingLevel = 1;
                        } elseif (preg_match('/heading\s*([1-4])|judul\s*([1-4])/i', $styleVal, $m)) {
                            $headingLevel = min(3, (int) ($m[1] ?: $m[2]));
                        }

                        if ($headingLevel !== null) {
                            $blocks[] = [
                                'type' => 'heading',
                                'level' => $headingLevel,
                                'text' => $plainText,
                                'runs' => $runs,
                            ];
                        } elseif ($isList) {
                            $blocks[] = [
                                'type' => 'list_item',
                                'text' => $plainText,
                                'runs' => $runs,
                            ];
                        } else {
                            $blocks[] = [
                                'type' => 'paragraph',
                                'text' => $plainText,
                                'runs' => $runs,
                            ];
                        }
                    } elseif ($node->localName === 'tbl') {
                        $rows = [];
                        $trNodes = $xpath->query('./w:tr', $node);
                        if ($trNodes !== false) {
                            foreach ($trNodes as $tr) {
                                $rowCells = [];
                                $tcNodes = $xpath->query('./w:tc', $tr);
                                if ($tcNodes !== false) {
                                    foreach ($tcNodes as $tc) {
                                        $cellParas = [];
                                        $pNodes = $xpath->query('.//w:p', $tc);
                                        if ($pNodes !== false) {
                                            foreach ($pNodes as $cp) {
                                                $t = trim($cp->textContent);
                                                if ($t !== '') {
                                                    $cellParas[] = $t;
                                                }
                                            }
                                        }
                                        $cellText = implode("\n", $cellParas);
                                        $wordCount += str_word_count($cellText);
                                        $rowCells[] = $cellText;
                                    }
                                }
                                if (! empty($rowCells)) {
                                    $rows[] = $rowCells;
                                }
                            }
                        }
                        if (! empty($rows)) {
                            $tablesCount++;
                            $blocks[] = [
                                'type' => 'table',
                                'rows' => $rows,
                            ];
                        }
                    }
                }
            }

            return [
                'format' => 'docx',
                'supports_iframe' => false,
                'summary' => [
                    'blocks_count' => count($blocks),
                    'tables_count' => $tablesCount,
                    'word_count' => $wordCount,
                ],
                'blocks' => $blocks,
                'slides' => [],
            ];
        } finally {
            $zip->close();
        }
    }

    /**
     * @return array<string, mixed>|null
     */
    private function parsePptx(string $fullPath): ?array
    {
        $zip = new ZipArchive;
        if ($zip->open($fullPath) !== true) {
            return null;
        }

        try {
            $slideEntries = [];
            for ($i = 0; $i < $zip->numFiles; $i++) {
                $name = $zip->getNameIndex($i);
                if (is_string($name) && preg_match('#^ppt/slides/slide(\d+)\.xml$#i', $name, $m)) {
                    $slideEntries[(int) $m[1]] = $name;
                }
            }
            ksort($slideEntries);

            if (empty($slideEntries)) {
                return null;
            }

            $imagesCache = [];
            $slides = [];
            $slideNum = 0;

            foreach ($slideEntries as $origIndex => $entryName) {
                $slideNum++;
                $slideXml = $zip->getFromName($entryName);
                if ($slideXml === false) {
                    continue;
                }

                $dom = new DOMDocument;
                $prevErrors = libxml_use_internal_errors(true);
                $loaded = $dom->loadXML($slideXml);
                libxml_clear_errors();
                libxml_use_internal_errors($prevErrors);

                if (! $loaded) {
                    continue;
                }

                $xpath = new DOMXPath($dom);
                $xpath->registerNamespace('p', 'http://schemas.openxmlformats.org/presentationml/2006/main');
                $xpath->registerNamespace('a', 'http://schemas.openxmlformats.org/drawingml/2006/main');
                $xpath->registerNamespace('r', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships');

                $title = '';
                $items = [];
                $tables = [];
                $images = [];

                $relsPath = "ppt/slides/_rels/slide{$origIndex}.xml.rels";
                $rels = $this->readRelationships($zip, $relsPath);

                $shapes = $xpath->query('.//p:sp');
                if ($shapes !== false) {
                    foreach ($shapes as $sp) {
                        $phTypeNode = $xpath->query('./p:nvSpPr/p:nvPr/p:ph/@type', $sp)->item(0);
                        $phType = $phTypeNode ? strtolower($phTypeNode->nodeValue ?? '') : '';
                        $paragraphs = $xpath->query('.//a:p', $sp);
                        $shapeLines = [];
                        if ($paragraphs !== false) {
                            foreach ($paragraphs as $p) {
                                if (! $p instanceof DOMElement) {
                                    continue;
                                }
                                $line = trim($p->textContent);
                                if ($line === '') {
                                    continue;
                                }
                                $lvlNode = $xpath->query('./a:pPr/@lvl', $p)->item(0);
                                $lvl = $lvlNode ? (int) $lvlNode->nodeValue : 0;
                                $shapeLines[] = ['text' => $line, 'level' => $lvl];
                            }
                        }

                        if (empty($shapeLines)) {
                            continue;
                        }

                        if (($phType === 'title' || $phType === 'ctrtitle') && $title === '') {
                            $title = implode(' ', array_column($shapeLines, 'text'));
                        } else {
                            foreach ($shapeLines as $sl) {
                                $items[] = $sl;
                            }
                        }
                    }
                }

                if ($title === '' && ! empty($items)) {
                    $first = array_shift($items);
                    $title = $first['text'];
                }

                $tblNodes = $xpath->query('.//a:tbl');
                if ($tblNodes !== false) {
                    foreach ($tblNodes as $tbl) {
                        $rows = [];
                        $trNodes = $xpath->query('./a:tr', $tbl);
                        if ($trNodes !== false) {
                            foreach ($trNodes as $tr) {
                                $rowCells = [];
                                $tcNodes = $xpath->query('./a:tc', $tr);
                                if ($tcNodes !== false) {
                                    foreach ($tcNodes as $tc) {
                                        $rowCells[] = trim($tc->textContent);
                                    }
                                }
                                if (! empty($rowCells)) {
                                    $rows[] = $rowCells;
                                }
                            }
                        }
                        if (! empty($rows)) {
                            $tables[] = $rows;
                        }
                    }
                }

                $blips = $xpath->query('.//p:pic//a:blip/@r:embed');
                if ($blips !== false) {
                    foreach ($blips as $blipAttr) {
                        $rId = $blipAttr->nodeValue ?? '';
                        $dataUri = $this->resolveZipImageDataUri($zip, 'ppt/slides/', $rels[$rId] ?? null, $imagesCache);
                        if ($dataUri !== null && count($images) < 4) {
                            $images[] = $dataUri;
                        }
                    }
                }

                // Extract speaker notes if linked via slide relationships
                $notes = '';
                foreach ($rels as $target) {
                    if (str_contains(strtolower($target), 'notesslide')) {
                        $notesEntry = $this->normalizeZipPath('ppt/slides/', $target);
                        $notesXml = $zip->getFromName($notesEntry);
                        if ($notesXml !== false) {
                            $notes = $this->extractPlainTextFromXml($notesXml, (string) $origIndex);
                        }
                        break;
                    }
                }

                $slides[] = [
                    'number' => $slideNum,
                    'title' => $title !== '' ? $title : "Slide {$slideNum}",
                    'items' => $items,
                    'tables' => $tables,
                    'images' => $images,
                    'notes' => $notes,
                ];
            }

            return [
                'format' => 'pptx',
                'supports_iframe' => false,
                'summary' => [
                    'slides_count' => count($slides),
                ],
                'blocks' => [],
                'slides' => $slides,
            ];
        } finally {
            $zip->close();
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function parseLegacyOfficeBinary(string $fullPath, string $ext, ?string $fallbackText): array
    {
        $raw = @file_get_contents($fullPath, false, null, 0, 524288) ?: '';
        $lines = [];

        // Extract printable UTF-16LE runs commonly stored in legacy OLE .doc/.ppt streams
        if ($raw !== '' && preg_match_all('/(?:[\x20-\x7E]\x00){6,}/', $raw, $utf16Matches)) {
            foreach ($utf16Matches[0] as $chunk) {
                $decoded = trim((string) @mb_convert_encoding($chunk, 'UTF-8', 'UTF-16LE'));
                if ($decoded !== '' && ! preg_match('/^(Root Entry|WordDocument|PowerPoint Document|SummaryInformation|Microsoft)/i', $decoded)) {
                    $lines[] = $decoded;
                }
            }
        }

        // Also extract clean ASCII text runs if UTF-16LE yielded little
        if (count($lines) < 3 && $raw !== '' && preg_match_all('/[\x20-\x7E]{8,}/', $raw, $asciiMatches)) {
            foreach ($asciiMatches[0] as $chunk) {
                $trimmed = trim($chunk);
                if ($trimmed !== '' && ! preg_match('/^(Root Entry|WordDocument|PowerPoint|Microsoft|Times New Roman|Arial|Calibri|Normal\.dotm)/i', $trimmed)) {
                    $lines[] = $trimmed;
                }
            }
        }

        $uniqueLines = array_values(array_unique(array_slice($lines, 0, 120)));
        $blocks = array_map(fn (string $l) => ['type' => 'paragraph', 'text' => $l], $uniqueLines);

        if (empty($blocks)) {
            $blocks = $this->fallbackParagraphs($fallbackText);
        }

        return [
            'format' => $ext,
            'supports_iframe' => false,
            'is_legacy_binary' => true,
            'summary' => [
                'blocks_count' => count($blocks),
            ],
            'blocks' => $blocks,
            'slides' => [],
        ];
    }

    /**
     * @return array<string, string>
     */
    private function readRelationships(ZipArchive $zip, string $relsPath): array
    {
        $xml = $zip->getFromName($relsPath);
        if ($xml === false) {
            return [];
        }

        $dom = new DOMDocument;
        $prevErrors = libxml_use_internal_errors(true);
        $loaded = $dom->loadXML($xml);
        libxml_clear_errors();
        libxml_use_internal_errors($prevErrors);

        if (! $loaded) {
            return [];
        }

        $map = [];
        foreach ($dom->getElementsByTagName('Relationship') as $rel) {
            if (! $rel instanceof DOMElement) {
                continue;
            }
            $id = $rel->getAttribute('Id');
            $target = $rel->getAttribute('Target');
            if ($id !== '' && $target !== '') {
                $map[$id] = $target;
            }
        }

        return $map;
    }

    /**
     * @param  array<string, string>  $cache
     */
    private function resolveZipImageDataUri(ZipArchive $zip, string $baseDir, ?string $target, array &$cache): ?string
    {
        if (! $target) {
            return null;
        }

        $entryPath = $this->normalizeZipPath($baseDir, $target);
        if (isset($cache[$entryPath])) {
            return $cache[$entryPath];
        }

        $ext = strtolower(pathinfo($entryPath, PATHINFO_EXTENSION));
        $mime = match ($ext) {
            'png' => 'image/png',
            'jpg', 'jpeg' => 'image/jpeg',
            'gif' => 'image/gif',
            'webp' => 'image/webp',
            default => null,
        };

        if ($mime === null) {
            return null;
        }

        $bytes = $zip->getFromName($entryPath);
        if ($bytes === false || strlen($bytes) > 350 * 1024) {
            return null;
        }

        $dataUri = 'data:'.$mime.';base64,'.base64_encode($bytes);
        $cache[$entryPath] = $dataUri;

        return $dataUri;
    }

    private function normalizeZipPath(string $baseDir, string $target): string
    {
        $cleanTarget = ltrim($target, '/');
        if (str_starts_with($target, '/')) {
            return $cleanTarget;
        }

        $parts = explode('/', rtrim($baseDir, '/').'/'.$cleanTarget);
        $resolved = [];
        foreach ($parts as $part) {
            if ($part === '' || $part === '.') {
                continue;
            }
            if ($part === '..') {
                array_pop($resolved);
            } else {
                $resolved[] = $part;
            }
        }

        return implode('/', $resolved);
    }

    private function extractPlainTextFromXml(string $xml, string $skipSlideNumber): string
    {
        $dom = new DOMDocument;
        $prevErrors = libxml_use_internal_errors(true);
        $loaded = $dom->loadXML($xml);
        libxml_clear_errors();
        libxml_use_internal_errors($prevErrors);

        if (! $loaded) {
            return '';
        }

        $xpath = new DOMXPath($dom);
        $xpath->registerNamespace('a', 'http://schemas.openxmlformats.org/drawingml/2006/main');
        $lines = [];
        $nodes = $xpath->query('//a:p');
        if ($nodes !== false) {
            foreach ($nodes as $p) {
                $txt = trim($p->textContent);
                if ($txt !== '' && $txt !== $skipSlideNumber) {
                    $lines[] = $txt;
                }
            }
        }

        return implode("\n", $lines);
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private function fallbackParagraphs(?string $text): array
    {
        $trimmed = trim((string) $text);
        if ($trimmed === '') {
            return [];
        }

        $paragraphs = array_filter(array_map('trim', preg_split('/\r\n|\r|\n/', $trimmed) ?: []));

        return array_values(array_map(
            fn (string $p) => ['type' => 'paragraph', 'text' => $p],
            $paragraphs
        ));
    }

    private function toPdfAscii(string $text): string
    {
        $converted = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $text);
        $clean = is_string($converted) && $converted !== '' ? $converted : $text;

        return preg_replace('/[^\x20-\x7E]/', ' ', $clean) ?? '';
    }
}
