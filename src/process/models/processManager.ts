import { Logger } from '@map-colonies/js-logger';
import { center } from '@turf/center';
import { inject, injectable } from 'tsyringe';
import { SERVICES } from '../../common/constants';
import { EnrichResponse, FeedbackResponse, IApplication, UserDataServiceResponse } from '../../common/interfaces';
import { fetchUserDataService } from '../../common/utils';

const arabicRegex = /[\u0600-\u06FF]/;

type UserData = NonNullable<UserDataServiceResponse[string]>;
const USER_DATA_FIELDS = ['firstName', 'lastName', 'displayName', 'mail', 'domains'] as const;

const isUserData = (value: unknown): value is Partial<UserData> => typeof value === 'object' && value !== null && !Array.isArray(value);

@injectable()
export class ProcessManager {
  public constructor(
    @inject(SERVICES.LOGGER) private readonly logger: Logger,
    @inject(SERVICES.APPLICATION) private readonly appConfig: IApplication
  ) {}

  public async process(feedbackResponse: FeedbackResponse): Promise<EnrichResponse> {
    const token = JSON.parse(Buffer.from(feedbackResponse.geocodingResponse.apiKey.split('.')[1], 'base64').toString()) as { sub: string };
    const text = this.getQueryText(feedbackResponse);

    const enrichedResponse: EnrichResponse = {
      query: {
        language: arabicRegex.test(text) ? 'ar' : 'he',
        text,
      },
      result: {
        rank: null,
      },
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      system: token?.sub,
      site: feedbackResponse.geocodingResponse.site,
      // eslint-disable-next-line @typescript-eslint/ban-ts-comment
      // @ts-expect-error
      duration: new Date(feedbackResponse.responseTime) - new Date(feedbackResponse.geocodingResponse.respondedAt),
      timestamp: new Date(),
    };
    if (feedbackResponse.chosenResultId === null) {
      return enrichedResponse;
    }
    return this.enrichData(feedbackResponse, enrichedResponse);
  }

  public getQueryText(feedbackResponse: FeedbackResponse): string {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    const { query, tile, command_name, mgrs, sub_tile, control_point } = feedbackResponse.geocodingResponse.response.geocoding.query;

    let text = query ?? tile ?? command_name ?? mgrs ?? '';
    const additionalInfo = sub_tile ?? control_point;
    text += additionalInfo != undefined ? `, ${additionalInfo}` : '';

    return text;
  }

  public async enrichData(feedbackResponse: FeedbackResponse, enrichedResponse: EnrichResponse): Promise<EnrichResponse> {
    const chosenResult: number = feedbackResponse.chosenResultId as number;
    const selectedResponse = feedbackResponse.geocodingResponse.response.features[chosenResult];

    const { endpoint, queryParams, headers } = this.appConfig.userDataService;
    const userId = feedbackResponse.geocodingResponse.userId;

    if (userId !== undefined) {
      const fetchedUserData = await fetchUserDataService(endpoint, userId, queryParams, headers);

      enrichedResponse.user = { name: userId, ...this.extractUserData(fetchedUserData, userId) };
    }

    enrichedResponse.result = {
      rank: chosenResult,
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      score: selectedResponse.properties?._score ?? 0,
      source: selectedResponse.properties.matches[0].source,
      layer: selectedResponse.properties.matches[0].layer,
      name: selectedResponse.properties.names.default,
      region: selectedResponse.properties.regions[0].region,
      location: center(selectedResponse),
    };
    return enrichedResponse;
  }

  // only known fields are copied, as every unknown key would become a new field in the elastic index mapping
  private extractUserData(fetchedUserData: UserDataServiceResponse, userId: string): Partial<UserData> {
    const userData: unknown = userId in fetchedUserData ? fetchedUserData[userId] : fetchedUserData;
    if (!isUserData(userData)) {
      return {};
    }

    const extracted: Partial<UserData> = {};
    for (const field of USER_DATA_FIELDS) {
      if (userData[field] !== undefined) {
        Object.assign(extracted, { [field]: userData[field] });
      }
    }
    return extracted;
  }
}
