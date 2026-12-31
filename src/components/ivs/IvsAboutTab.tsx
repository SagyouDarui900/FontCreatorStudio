import React from 'react';
import { ThemeClasses } from '../../types';

export interface IvsAboutTabProps {
  themeClasses: ThemeClasses;
}

export const IvsAboutTab: React.FC<IvsAboutTabProps> = ({ themeClasses }) => (
  <div className={`space-y-4 text-xs leading-relaxed ${themeClasses.textPrimary}`}>
    <h3 className={`text-xs font-bold ${themeClasses.textPrimary}`}>IVS（Ideographic Variation Sequence）とは？</h3>
    <p>
      従来のUnicodeでは「辻」や「葛」といった漢字は1つのコードポイント（例: 辻=U+8FBB）しか割り当てられていませんでしたが、
      人名・地名における「一点しんにょう」と「二点しんにょう」のように、微細だが区別が必要な字形差を表現するために制定された仕組みです。
    </p>
    <p>
      親文字（基底漢字）の直後に異体字セレクタ（漢字IVS: <code>U+E0100〜U+E01EF</code> / 標準SVS: <code>U+FE00〜U+FE0F</code>）を付与することで、
      同一コードポイントでありながら異なるグリフ（字形）を切り替えて表示できます。
    </p>

    <h3 className={`text-xs font-bold mt-4 ${themeClasses.textPrimary}`}>OpenType 出力仕様（cmap format 14）</h3>
    <p>
      登録・作図した IVS 異体字は、OTF 書き出し時に独立した非符号化グリフとしてフォントへ格納され、
      OpenType <code>cmap format 14 (Platform 0 / Encoding 5: Unicode Variation Sequences)</code> の <code>NonDefaultUVS</code> テーブルへマッピングされます。
      書き出した OTF を再びアプリへ読み込んだ際も、cmap format 14 の定義が復元されます。
    </p>
  </div>
);
